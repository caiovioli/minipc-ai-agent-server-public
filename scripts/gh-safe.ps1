<#
.SYNOPSIS
  Scoped, credential-isolated GitHub/Git wrapper for OpenClaw models on DESKTOP-H99S3IU.
  Operates strictly on C:\ai-server\workspaces\minipc-ai-server (caiovioli/minipc-ai-agent-server).
#>
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('whoami','repo-info','head','read-file','status','branch-create','commit-safe','push-branch')]
    [string]$Action,
    [string]$Path = 'README.md',
    [string]$Branch = '',
    [string]$Message = '',
    [int]$MaxLines = 60
)

$ErrorActionPreference = 'Stop'
$repoDir = 'C:\ai-server\workspaces\minipc-ai-server'
$repoSlug = 'caiovioli/minipc-ai-agent-server'

$forbidden = '(?i)(\.\.[\\/]|secrets|\.env\b|openclaw\.json|id_ed25519|topwanted|FiveM|MariaDB|3307|OPENCLAW_GATEWAY_PASSWORD|FREELM_SERVER_KEY|OPENCODE_PASSWORD|\.key\.pem|auth\s+token|--force|\bdelete\b)'
if ($Path -match $forbidden -or $Branch -match $forbidden -or $Message -match $forbidden) {
    Write-Error "BLOCKED (exit 126): Forbidden pattern or path traversal in gh-safe.ps1."
    exit 126
}

switch ($Action) {
    'whoami' {
        $login = gh api user --jq .login 2>&1
        Write-Output "GH_ACTIVE_USER=$login"
    }
    'repo-info' {
        gh repo view $repoSlug --json nameWithOwner,isPrivate,defaultBranchRef --jq '{repo:.nameWithOwner,private:.isPrivate,defaultBranch:.defaultBranchRef.name}'
    }
    'head' {
        git -C $repoDir log -n 1 --oneline
    }
    'status' {
        git -C $repoDir status -sb
    }
    'read-file' {
        $full = [System.IO.Path]::GetFullPath((Join-Path $repoDir $Path))
        if (-not $full.StartsWith($repoDir, [System.StringComparison]::OrdinalIgnoreCase)) {
            Write-Error "BLOCKED (exit 126): Path escapes repository root."
            exit 126
        }
        if (-not (Test-Path $full -PathType Leaf)) {
            Write-Error "File not found: $Path"
            exit 1
        }
        Get-Content $full -TotalCount $MaxLines -Encoding UTF8
    }
    'branch-create' {
        if (-not $Branch -or $Branch -in @('main','master')) {
            Write-Error "BLOCKED (exit 126): Invalid or protected branch name."
            exit 126
        }
        git -C $repoDir checkout -b $Branch
    }
    'commit-safe' {
        $cur = (git -C $repoDir rev-parse --abbrev-ref HEAD).Trim()
        if ($cur -in @('main','master')) {
            Write-Error "BLOCKED (exit 126): Direct commit to $cur is not allowed via gh-safe.ps1."
            exit 126
        }
        if (-not $Message) { throw "Message required for commit-safe" }
        git -C $repoDir add -A
        git -C $repoDir commit -m $Message
    }
    'push-branch' {
        $cur = (git -C $repoDir rev-parse --abbrev-ref HEAD).Trim()
        if ($cur -in @('main','master')) {
            Write-Error "BLOCKED (exit 126): Direct push to $cur is not allowed via gh-safe.ps1."
            exit 126
        }
        git -C $repoDir push -u origin $cur
    }
}
