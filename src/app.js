import { challenge, repair } from './stations/routing.js';
import { bias, arena } from './stations/bias.js';
import { ship } from './stations/ship.js';
import routingData from './data/routing.json';
import biasData from './data/bias.json';
import shipData from './data/ship.json';

const stations = new Map([
  ['challenge', [challenge, routingData]], ['prompt', [repair, routingData]],
  ['bias', [bias, biasData]], ['arena', [arena, biasData]], ['ship', [ship, shipData]]
]);
const $ = id => document.getElementById(id);
const links = [...document.querySelectorAll('a[data-station]')];
const names = [...stations.keys()];
let current = 0;
let dispose;

function mount() {
  const name = location.hash.slice(1).split('/')[0];
  const id = stations.has(name) ? name : 'challenge';
  current = names.indexOf(id);
  const title = links[current].textContent.trim().slice(2).trim();
  document.title = title + ' · AI Decision Lab';
  links.forEach((a,i) => {
    if (i===current) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  });
  $('station-index').textContent = '0'+(current+1)+' of 05';
  $('previous').hidden = current === 0;
  $('previous').href = '#' + names[Math.max(current-1,0)];
  $('next').href = '#' + names[(current+1)%5];
  $('next').textContent = current===4 ? 'Start again →' : 'Next · '+links[current+1].textContent.trim().slice(2).trim()+' →';
  if(typeof dispose==='function') dispose();
  const host = document.createElement('section');
  $('station').replaceChildren(host);
  const [render, data] = stations.get(id);
  dispose = render(host, data);
  window.scrollTo(0,0);
}
function stage(active) {
  document.body.classList.toggle('dl-present',active);
  $('stage').setAttribute('aria-pressed',String(active));
  $('stage').textContent = active ? 'Exit stage' : 'Stage view';
}
$('stage').onclick=()=>stage(!document.body.classList.contains('dl-present'));
$('help').onclick=()=>$('keys').showModal();
$('close-help').onclick=()=>$('keys').close();
window.addEventListener('keydown',e=>{
  if(e.defaultPrevented || e.repeat || e.altKey || e.ctrlKey || e.metaKey || $('keys').open) return;
  if(e.key==='Escape'){ stage(false); return; }
  if(!$('usekeys').checked || e.target.closest('input,select,textarea,[contenteditable=true],[role=slider],[role=tablist]'))return;
  if(current === 0 && /^[abx]$/i.test(e.key)) document.querySelector('.rt-pick[data-value="' + e.key.toUpperCase() + '"]')?.click();
  else if(e.key.toLowerCase()==='s')$('stage').click();
  else if(/^[1-5]$/.test(e.key)) location.hash=names[Number(e.key)-1];
  else if(e.key==='ArrowRight' && current<4) location.hash=names[current+1];
  else if(e.key==='ArrowLeft' && current>0) location.hash=names[current-1];
  else return;
  e.preventDefault();
});
window.addEventListener('hashchange',()=>{ if(location.hash!=='#content'){mount();$('content').focus({preventScroll:true});} });
mount();
