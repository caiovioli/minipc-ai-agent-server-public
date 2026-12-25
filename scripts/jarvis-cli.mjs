const BASE = 'http://127.0.0.1:7756';
const args = process.argv.slice(2);
const cmd = args[0] || 'status';

function flag(name) {
  const i = args.indexOf('--' + name);
  return (i !== -1 && i + 1 < args.length) ? args[i + 1] : '';
}

(async () => {
  if (cmd === 'workers') {
    console.log(await fetch(`${BASE}/workers`).then(r => r.text()));
  } else if (cmd === 'status') {
    console.log(await fetch(`${BASE}/missions`).then(r => r.text()));
  } else if (cmd === 'create') {
    const title = flag('title') || 'Missão CLI';
    const objective = flag('objective') || title;
    console.log(await fetch(`${BASE}/missions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, objective })
    }).then(r => r.text()));
  } else if (['pause', 'resume', 'cancel'].includes(cmd)) {
    const id = flag('id');
    console.log(await fetch(`${BASE}/missions/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: cmd })
    }).then(r => r.text()));
  } else if (cmd === 'provision') {
    const provider = flag('provider');
    const model = flag('model');
    console.log(await fetch(`${BASE}/provision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, model })
    }).then(r => r.text()));
  }
})();
