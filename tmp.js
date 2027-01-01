import {lif_url_parse, O, O_mk} from './util.js';
let lif = globalThis.$lif;

// tmp domains: a webapp played without a domain of its own.
// tmp.<root> is the gateway: it gives each webapp a domain (tmp--1,
// tmp--2...: a separate origin, so its own localStorage) and redirects to
// it. It never plays a webapp itself.
// tmp--N.<root> plays the webapp it was given. It never changes it.
// tmp--preview.<root> plays any webapp it is given, for the preview of the
// gateway. All the previewed webapps share this one origin.
// webapp: 'github:user/repo', or the pkg given to boot_app() as JSON:
// '{"lif": {"webapp": "github:user/repo", ...}}'
let page = lif_url_parse();
function tmp_url(sub, webapp){
  let u = lif_url_parse(sub);
  if (webapp)
    u.searchParams.set('webapp', webapp);
  return ''+u;
}

function html_elm_frag(html){
  const template = document.createElement('template');
  template.innerHTML = html;
  return template.content.children; // returns HTMLCollection
}

// gateway
// The assignments (webapp -> N) are kept, so the same webapp gets the same
// domain again.
function gateway_alloc(webapp){
  let s = localStorage.getItem('tmp_webapps');
  let t = s && O_mk(JSON.parse(s)) || O();
  let n = t[webapp];
  if (!n){
    n = t[webapp] = Math.max(0, ...Object.values(t))+1;
    localStorage.setItem('tmp_webapps', JSON.stringify(t));
  }
  return n;
}

function gateway_go(webapp){
  window.location = tmp_url('tmp--'+gateway_alloc(webapp), webapp);
}

function input_webapp(){
  let body = document.querySelector('body');
  const e = html_elm_frag(`
    <h1>Enter LIF webapp: <input class=webapp><button class=go>GO</button>
      <button class=perm>Get permanent domain name</button></h1>
    <h2>
      Examples:<br>
      <a href=#>npm:lif-basic</a><br>
      <a href=#>github:lif-zone/lif-basic</a><br>
      <a href=#>gitlab:lif-zone/lif-basic</a><br>
    </h2>
    <iframe class=preview hidden allow=cross-origin-isolated
      style="width: 100%; height: 70vh"></iframe>
  `);
  for (let c; c = e[0];)
    body.appendChild(c);
  const input = body.querySelector('input.webapp');
  const btn = body.querySelector('button.go');
  const h2 = body.querySelector('h2');
  // preview: the webapp typed is played in the iframe, once the typing
  // stopped for a second
  const preview = body.querySelector('iframe.preview');
  let preview_timer, preview_webapp = '';
  const preview_set = ()=>{
    clearTimeout(preview_timer);
    preview_timer = setTimeout(()=>{
      const val = input.value.trim();
      if (val==preview_webapp)
        return;
      preview_webapp = val;
      preview.hidden = !val;
      preview.src = val ? tmp_url('tmp--preview', val) : 'about:blank';
    }, 1000);
  };
  input.addEventListener('input', preview_set);
  // an example only fills the input: GO is left to the user
  for (let a of h2.querySelectorAll('a')){
    a.addEventListener('click', ev=>{
      ev.preventDefault();
      input.value = a.textContent;
      input.focus();
      preview_set();
    });
  }
  const go = ()=>{
    const val = input.value.trim();
    if (!val)
      return;
    gateway_go(val);
  };
  btn.addEventListener('click', go);
  input.addEventListener('keydown', e=>{ if (e.key=='Enter') go(); });
  // a permanent domain: the wallet registers it. It also tells whether the
  // domain is available.
  body.querySelector('button.perm').addEventListener('click', ()=>{
    h2.innerHTML = `https://<input class=domain placeholder=your-domain>`
      +`<span></span> <button class=reg>Register domain</button>`;
    // As in Wallet, show a public domain when registering on localhost.
    let ending = '.'+(page.root=='localhost' ? 'pub.site' : page.root);
    h2.querySelector('span').textContent = ending;
    const domain = h2.querySelector('input.domain');
    const reg = ()=>{
      const webapp = input.value.trim();
      const name = domain.value.trim().toLowerCase();
      if (!webapp)
        return input.focus();
      if (!name)
        return domain.focus();
      let u = lif_url_parse('wallet/get_domain');
      u.searchParams.set('domain', name+ending);
      u.searchParams.set('webapp', webapp);
      window.location = u;
    };
    h2.querySelector('button.reg').addEventListener('click', reg);
    domain.addEventListener('keydown', e=>{ if (e.key=='Enter') reg(); });
    domain.focus();
  });
}

function gateway(){
  let webapp = new URLSearchParams(location.search).get('webapp');
  if (webapp)
    return gateway_go(webapp);
  input_webapp();
}

// tmp--N
// This tmp domain is registered to another webapp than the one asked for
function webapp_conflict(cur, req){
  let body = document.body;
  let add = (tag, text)=>{
    let e = document.createElement(tag);
    e.textContent = text;
    body.appendChild(e);
    return e;
  };
  add('h1', 'This domain is registered to a different webapp');
  add('h2', 'Registered: '+cur);
  add('h2', 'Requested: '+req);
  add('button', 'Keep '+cur).onclick = ()=>{
    let q = new URLSearchParams(location.search);
    q.delete('webapp');
    let qs = ''+q;
    window.location = location.origin+location.pathname+(qs ? '?'+qs : '')
      +location.hash;
  };
  // the gateway gives it a domain
  add('button', 'Open '+req+' on its own domain').onclick = ()=>{
    window.location = tmp_url('tmp', req);
  };
}

async function tmp_webapp_resolve(){
  let q = new URLSearchParams(location.search);
  let ls = localStorage.getItem('tmp_webapp');
  let qs = q.get('webapp');
  if (qs && ls && qs!=ls)
    return webapp_conflict(ls, qs);
  let webapp = qs||ls;
  // not given a webapp yet: the gateway asks for one
  if (!webapp){
    window.location = tmp_url('tmp');
    return;
  }
  if (!ls)
    localStorage.setItem('tmp_webapp', webapp);
  // the webapp is registered here: on to a clean url
  if (qs){
    q.delete('webapp');
    let _qs = ''+q;
    window.location = location.origin+location.pathname+(_qs ? '?'+_qs : '')
      +location.hash;
    return;
  }
  return await webapp_boot(webapp);
}

async function webapp_boot(webapp){
  return await lif.boot.boot_app(webapp[0]=='{' ? JSON.parse(webapp) :
    {lif: {webapp}});
}

// tmp--preview
// The webapp is kept only for this tab (sessionStorage), so the previewed
// webapp can reload and move between its pages, on a clean url.
async function preview_play(){
  let q = new URLSearchParams(location.search);
  let webapp = q.get('webapp');
  if (webapp){
    sessionStorage.setItem('tmp_webapp', webapp);
    q.delete('webapp');
    let qs = ''+q;
    history.replaceState(null, '', location.pathname+(qs ? '?'+qs : '')
      +location.hash);
  }
  webapp ||= sessionStorage.getItem('tmp_webapp');
  if (!webapp)
    return;
  return await webapp_boot(webapp);
}

if (page.sub=='tmp')
  gateway();
else if (page.sub=='tmp--preview')
  await preview_play();
else
  await tmp_webapp_resolve();
