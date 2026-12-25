<#
.SYNOPSIS
  Generates a local Root CA (MiniPC-AI-Local-CA) and a 365-day IP-SAN TLS
  certificate for OpenClaw on <MINIPC_LAN_IP> (DESKTOP-H99S3IU).
#>
[CmdletBinding()]
param(
    [switch]$Force
)

$ErrorActionPreference = 'Stop'

$tlsDir     = 'C:\ai-server\secrets\tls'
$configDir  = 'C:\ai-server\config'
$caCertPem  = Join-Path $tlsDir 'minipc-local-ca.crt.pem'
$caCertCer  = Join-Path $tlsDir 'minipc-local-ca.cer'
$caKeyPem   = Join-Path $tlsDir 'minipc-local-ca.key.pem'
$publicCer  = Join-Path $configDir 'minipc-local-ca.cer'
$leafCert   = Join-Path $tlsDir 'openclaw-<MINIPC_LAN_IP>.crt.pem'
$leafKey    = Join-Path $tlsDir 'openclaw-<MINIPC_LAN_IP>.key.pem'

if (-not (Test-Path $tlsDir)) {
    New-Item -ItemType Directory -Path $tlsDir -Force | Out-Null
}
if (-not (Test-Path $configDir)) {
    New-Item -ItemType Directory -Path $configDir -Force | Out-Null
}

# Restrict NTFS ACL on C:\ai-server\secrets\tls to SYSTEM and <WINDOWS_USER>
$acl = New-Object System.Security.AccessControl.DirectorySecurity
$acl.SetAccessRuleProtection($true, $false)
$ruleSystem = New-Object System.Security.AccessControl.FileSystemAccessRule(
    'NT AUTHORITY\SYSTEM', 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'
)
$ruleUser = New-Object System.Security.AccessControl.FileSystemAccessRule(
    "$env:COMPUTERNAME\<WINDOWS_USER>", 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow'
)
$acl.AddAccessRule($ruleSystem)
$acl.AddAccessRule($ruleUser)
Set-Acl -Path $tlsDir -AclObject $acl

if (-not $Force -and (Test-Path $caCertPem) -and (Test-Path $leafCert) -and (Test-Path $leafKey)) {
    Write-Output "TLS_EXISTS: $leafCert (use -Force to regenerate)"
    exit 0
}

$now = [DateTimeOffset]::UtcNow

# 1. Generate Root CA (5 years)
$caRsa = [System.Security.Cryptography.RSA]::Create(2048)
$caReq = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
    'CN=MiniPC-AI-Local-CA',
    $caRsa,
    [System.Security.Cryptography.HashAlgorithmName]::SHA256,
    [System.Security.Cryptography.RSASignaturePadding]::Pkcs1
)
$caReq.CertificateExtensions.Add(
    [System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($true, $true, 0, $true)
)
$caReq.CertificateExtensions.Add(
    [System.Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new(
        ([System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::KeyCertSign -bor
         [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::CrlSign),
        $true
    )
)
$caSki = [System.Security.Cryptography.X509Certificates.X509SubjectKeyIdentifierExtension]::new($caReq.PublicKey, $false)
$caReq.CertificateExtensions.Add($caSki)

$caCert = $caReq.CreateSelfSigned($now.AddMinutes(-5), $now.AddYears(5))

$caPemText = $caCert.ExportCertificatePem()
$caKeyText = $caRsa.ExportPkcs8PrivateKeyPem()
[System.IO.File]::WriteAllText($caCertPem, $caPemText, [System.Text.UTF8Encoding]::new($false))
[System.IO.File]::WriteAllText($caKeyPem,  $caKeyText, [System.Text.UTF8Encoding]::new($false))
[System.IO.File]::WriteAllBytes($caCertCer, $caCert.RawData)
Copy-Item -Path $caCertCer -Destination $publicCer -Force

# 2. Generate Leaf Server Cert (365 days, IP SAN <MINIPC_LAN_IP> + DNS DESKTOP-H99S3IU)
$leafRsa = [System.Security.Cryptography.RSA]::Create(2048)
$leafReq = [System.Security.Cryptography.X509Certificates.CertificateRequest]::new(
    'CN=<MINIPC_LAN_IP>',
    $leafRsa,
    [System.Security.Cryptography.HashAlgorithmName]::SHA256,
    [System.Security.Cryptography.RSASignaturePadding]::Pkcs1
)
$leafReq.CertificateExtensions.Add(
    [System.Security.Cryptography.X509Certificates.X509BasicConstraintsExtension]::new($false, $false, 0, $true)
)
$leafReq.CertificateExtensions.Add(
    [System.Security.Cryptography.X509Certificates.X509KeyUsageExtension]::new(
        ([System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::DigitalSignature -bor
         [System.Security.Cryptography.X509Certificates.X509KeyUsageFlags]::KeyEncipherment),
        $true
    )
)
$ekuOids = [System.Security.Cryptography.OidCollection]::new()
[void]$ekuOids.Add([System.Security.Cryptography.Oid]::new('1.3.6.1.5.5.7.3.1', 'Server Authentication'))
$leafReq.CertificateExtensions.Add(
    [System.Security.Cryptography.X509Certificates.X509EnhancedKeyUsageExtension]::new($ekuOids, $false)
)

$sanBuilder = [System.Security.Cryptography.X509Certificates.SubjectAlternativeNameBuilder]::new()
$sanBuilder.AddIpAddress([System.Net.IPAddress]::Parse('<MINIPC_LAN_IP>'))
$sanBuilder.AddDnsName('DESKTOP-H99S3IU')
$leafReq.CertificateExtensions.Add($sanBuilder.Build())

$leafSki = [System.Security.Cryptography.X509Certificates.X509SubjectKeyIdentifierExtension]::new($leafReq.PublicKey, $false)
$leafReq.CertificateExtensions.Add($leafSki)
$leafReq.CertificateExtensions.Add(
    [System.Security.Cryptography.X509Certificates.X509AuthorityKeyIdentifierExtension]::CreateFromSubjectKeyIdentifier($caSki)
)

$serial = [byte[]]::new(16)
[System.Security.Cryptography.RandomNumberGenerator]::Fill($serial)
$serial[0] = $serial[0] -band 0x7F

$signedLeaf = $leafReq.Create($caCert, $now.AddMinutes(-5), $now.AddDays(365), $serial)
$fullChainPem = $signedLeaf.ExportCertificatePem().TrimEnd() + "`n" + $caPemText.TrimEnd() + "`n"
$leafKeyText  = $leafRsa.ExportPkcs8PrivateKeyPem()

[System.IO.File]::WriteAllText($leafCert, $fullChainPem, [System.Text.UTF8Encoding]::new($false))
[System.IO.File]::WriteAllText($leafKey,  $leafKeyText,  [System.Text.UTF8Encoding]::new($false))

Write-Output "TLS_GENERATED=PASS"
Write-Output "CA_THUMBPRINT=$($caCert.Thumbprint)"
Write-Output "LEAF_THUMBPRINT=$($signedLeaf.Thumbprint)"
Write-Output "PUBLIC_CA_CER=$publicCer"

