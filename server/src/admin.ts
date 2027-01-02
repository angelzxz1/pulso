/** Página de admin.pulsotracker.com. La contraseña solo vive en la memoria de la página: al recargar se pide otra vez. */

const STYLE = `
:root{color-scheme:dark}*{box-sizing:border-box}
body{margin:0;background:#0E0F11;color:#E8EAED;font:16px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}
main{max-width:560px;margin:0 auto;padding:32px 16px 64px;display:flex;flex-direction:column;gap:18px}
h1{font-size:24px;margin:0}h2{font-size:20px;margin:0;overflow-wrap:anywhere}p{margin:0;color:#9AA0AA;font-size:14px}
form,section{display:flex;flex-direction:column;gap:12px}[hidden]{display:none!important}
label{display:flex;flex-direction:column;gap:6px;font-size:14px;color:#9AA0AA}
input{min-height:48px;padding:0 14px;border-radius:12px;border:1px solid #3A3D45;background:#17181C;color:#F4F5F7;font:inherit;width:100%}
button{min-height:48px;padding:0 16px;border-radius:14px;border:0;background:#2A2C33;color:#F4F5F7;font:inherit;font-weight:600;cursor:pointer}
button:disabled{opacity:.5}button.main{background:#F4F5F7;color:#0E0F11}button.danger{background:#FF7A6B;color:#0E0F11}
ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px}
li{display:flex;align-items:center;gap:10px;padding:6px 6px 6px 14px;border:1px solid #2A2C33;border-radius:14px;background:#17181C}
li span{flex:1;min-width:0;overflow-wrap:anywhere}li button{min-height:40px;font-size:13px}
#msg{min-height:21px;color:#E8EAED}#msg.bad{color:#FF7A6B}
.card{border:1px solid #2A2C33;border-radius:16px;padding:16px}
`;

const SCRIPT = `
const $ = (id) => document.getElementById(id);
let key = '', current = null;
const say = (text, bad) => { $('msg').textContent = text; $('msg').className = bad ? 'bad' : ''; };
const ERRORS = {
  key: 'La contraseña no es correcta.', nokey: 'Todavía no hay una contraseña puesta en el servidor.',
  shortkey: 'La contraseña puesta en el servidor es muy corta: tiene que tener al menos 14 caracteres.',
  busy: 'Demasiados intentos. Espera un minuto.', notfound: 'No hay ningún torneo ni liga con ese ID.',
};
async function call(method, path, body) {
  document.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    const res = await fetch('/api/' + path, {
      method, headers: { Authorization: 'Bearer ' + encodeURIComponent(key), 'Content-Type': 'application/json' }, body: body && JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) { say(ERRORS[data.error] || 'No se pudo completar.', true); return null; }
    say('');
    return data;
  } catch { say('No hay conexión con el servidor.', true); return null; }
  finally { document.querySelectorAll('button').forEach((b) => { b.disabled = false; }); }
}
function show(t) {
  current = t;
  $('found').hidden = !t;
  if (!t) return;
  const day = (ms) => new Date(ms).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' });
  $('name').textContent = t.name;
  $('info').textContent = [t.id.slice(0, 4) + '-' + t.id.slice(4), t.state, t.players.length + ' jugadores', 'creado el ' + day(t.createdAt), 'último cambio el ' + day(t.touchedAt)].join(' · ');
  $('public').textContent = t.hidden ? 'Los resultados están ocultos: nadie puede buscarlos.' : t.league ? 'Cualquiera con el ID puede ver la liga.' : 'Cualquiera con el ID puede buscar los resultados cuando termine.';
  $('hide').textContent = t.hidden ? 'Mostrar los resultados' : 'Ocultar los resultados';
  $('players').replaceChildren(...t.players.map((p, i) => {
    const li = document.createElement('li'), name = document.createElement('span');
    name.textContent = p.name;
    li.append(name);
    if (t.league ? !/^jugador \\d+$/i.test(p.name) : p.name !== 'Jugador ' + (i + 1)) {
      const b = document.createElement('button');
      b.textContent = 'Quitar nombre';
      b.onclick = async () => {
        if (!confirm('¿Cambiar "' + p.name + '" por "Jugador ' + (t.league ? '…' : i + 1) + '"? No se puede deshacer.')) return;
        const r = await call('POST', 't/' + t.id, { action: 'anonymize', playerId: p.id });
        if (r) { show(r); say('Nombre cambiado.' + (r.league ? ' Cámbialo también en sus torneos.' : '')); }
      };
      li.append(b);
    }
    return li;
  }));
}
$('login').onsubmit = async (e) => {
  e.preventDefault();
  key = $('key').value;
  if (await call('GET', 'login')) { $('login').hidden = true; $('panel').hidden = false; $('id').focus(); }
};
$('search').onsubmit = async (e) => {
  e.preventDefault();
  const id = $('id').value.toUpperCase().replace(/[^0-9A-Z]/g, '');
  show(null);
  if (id.length !== 8) return say('El ID tiene 8 letras y números.', true);
  show(await call('GET', 't/' + id));
};
$('hide').onclick = async () => {
  const r = await call('POST', 't/' + current.id, { action: current.hidden ? 'show' : 'hide' });
  if (r) { show(r); say(r.hidden ? 'Resultados ocultos.' : 'Resultados visibles.'); }
};
$('erase').onclick = async () => {
  if (!confirm('¿Borrar "' + current.name + '" para siempre?' + (current.league ? ' Los torneos que la forman no se borran.' : ' Se desconectan todos sus teléfonos.') + ' No se puede deshacer.')) return;
  if (await call('DELETE', 't/' + current.id)) { show(null); $('id').value = ''; say('Borrado.'); }
};
`;

export function adminPage(): Response {
  const nonce = crypto.randomUUID();
  const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Administrar torneos · Pulso</title>
<style nonce="${nonce}">${STYLE}</style>
</head>
<body>
<main>
  <h1>Administrar torneos</h1>
  <form id="login">
    <input name="username" value="admin" autocomplete="username" hidden>
    <label>Contraseña<input id="key" type="password" autocomplete="current-password" required></label>
    <button class="main">Entrar</button>
  </form>
  <section id="panel" hidden>
    <form id="search">
      <label>ID del torneo o la liga<input id="id" placeholder="K7MQ-2XRD" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
      <button class="main">Buscar</button>
    </form>
  </section>
  <p id="msg" role="status"></p>
  <section id="found" class="card" hidden>
    <h2 id="name"></h2>
    <p id="info"></p>
    <p id="public"></p>
    <button id="hide"></button>
    <ul id="players" aria-label="Jugadores"></ul>
    <button id="erase" class="danger">Borrar para siempre</button>
  </section>
</main>
<script nonce="${nonce}">${SCRIPT}</script>
</body>
</html>`;
  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Strict-Transport-Security': 'max-age=31536000',
      'X-Robots-Tag': 'noindex',
    },
  });
}
