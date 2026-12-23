// Mobile shell: keeps the existing controls and their event handlers.
function scalePreview(){const paper=$('paper'),frame=$('paperFrame');if(!frame||activeView!=='preview')return;const scale=Math.min(1,frame.clientWidth/794);paper.style.transform=`scale(${scale})`;frame.style.height=Math.ceil(paper.scrollHeight*scale)+'px'}
(() => {
  const header=document.querySelector('header'),control=document.querySelector('.employeecontrol');
  const logo=document.querySelector('.brand-logo');header.replaceChildren();
  const brand=document.createElement('a');brand.className='compact-brand';brand.href='#';brand.setAttribute('aria-label','MVF Informes: ir al informe');brand.append(logo);brand.onclick=e=>{e.preventDefault();showView('editor')};
  $('employeeSelect').setAttribute('aria-label','Empleado activo');
  $('addEmployee').textContent='+';$('addEmployee').setAttribute('aria-label','Agregar empleado');$('addEmployee').title='Agregar empleado';
  const employeeLabel=$('employeeSelect').parentElement;employeeLabel.firstChild.textContent='';
  const topActions=document.createElement('div');topActions.className='top-actions';
  $('newReport').textContent='+ Nuevo informe';$('newReport').className='secondary';topActions.append($('driveStatus'));
  header.append(brand,control,topActions);
  const nav=document.querySelector('.workspacetabs');nav.className='bottom-nav';nav.setAttribute('role','tablist');nav.setAttribute('aria-label','Navegación principal');
  const previewButton=document.createElement('button');previewButton.type='button';previewButton.id='showPreview';previewButton.onclick=()=>{showView('preview');window.scrollTo(0,0)};
  $('showEditor').after(previewButton);
  const icons={showEditor:'<path d="M14 3H5v18h14V8zM14 3v5h5M8 12h8M8 16h6"/>',showPreview:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',showHistory:'<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v5l3 2"/>',showBoard:'<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h4M7 17h7"/>'};
  const panels={showEditor:'editorView',showPreview:'previewView',showBoard:'boardView',showHistory:'historyView'};
  for(const [id,label] of [['showEditor','Informe'],['showPreview','Vista previa'],['showBoard','Cuadro'],['showHistory','Historial']]){const el=$(id);el.innerHTML=`<svg viewBox="0 0 24 24" aria-hidden="true">${icons[id]}</svg><span>${label}</span>`;el.setAttribute('role','tab');el.setAttribute('aria-controls',panels[id])}
  $('showBoard').onclick=()=>{showView('board');window.scrollTo(0,0)};
  document.body.append(nav);document.querySelector('.workspacebar').remove();
  const preview=document.querySelector('.preview');preview.id='previewView';preview.hidden=true;$('editorView').after(preview);
  const frame=document.createElement('div');frame.id='paperFrame';$('paper').before(frame);frame.append($('paper'));
  const actions=document.querySelector('.actions');actions.className='fixed-actions';actions.setAttribute('aria-label','Acciones del informe');
  $('saveReport').textContent='Guardar';$('saveReport').setAttribute('aria-label','Guardar en historial');$('closeReport').setAttribute('aria-label','Cerrar informe: genera el Word y lo envía a Drive');
  actions.append($('newReport'));document.body.append(actions);document.querySelector('.note')?.remove();
  const top=document.querySelector('.top');const title=document.createElement('h1');title.textContent='Informe de servicio';top.replaceChildren(title,$('reportStatus'));
  document.querySelectorAll('.panel > .section').forEach(section=>{const details=document.createElement('details');details.className='section';details.open=!!section.querySelector('#tasks');const summary=document.createElement('summary'),heading=section.querySelector('.sectionhead');summary.append(...heading.childNodes);heading.remove();const check=document.createElement('span');check.className='section-check';check.setAttribute('aria-label','Con datos');summary.append(check);const body=document.createElement('div');body.className='section-body';body.append(...section.childNodes);details.append(summary,body);section.replaceWith(details)});
  $('objective').setAttribute('aria-label','Objetivo o motivo de intervención');$('recommendations').setAttribute('aria-label','Recomendaciones');
  const localTitle=document.querySelector('.mine-title'),list=$('historyList');
  const history=$('historyView');history.append(localTitle,list);
  const gearPath=(cx,cy,r,teeth,depth,hole)=>{const s=Math.PI*2/teeth,p=[];for(let i=0;i<teeth;i++)for(const [k,rad] of [[-.27,r-depth],[-.14,r],[.14,r],[.27,r-depth]])p.push((cx+rad*Math.cos((i+k)*s)).toFixed(1)+' '+(cy+rad*Math.sin((i+k)*s)).toFixed(1));return `M${p.join('L')}ZM${cx+hole} ${cy}a${hole} ${hole} 0 1 0 ${-2*hole} 0a${hole} ${hole} 0 1 0 ${2*hole} 0Z`};
  const check=(x,y)=>`<g class="sc-check" style="transform-origin:${x}px ${y}px"><circle cx="${x}" cy="${y}" r="16" fill="#2fbf6f"/><path d="M${x-8} ${y} l6 6 l11 -12" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  const finger=(x,y,h)=>`<rect x="${x}" y="${y}" width="9" height="${h}" rx="4.5" fill="#f0a030" stroke="#c4740e" stroke-width="1.2"/>`;
  const tuerca=`<svg class="busy-scene scene-tuerca" viewBox="0 0 220 170" aria-hidden="true"><defs><linearGradient id="scSleeve"><stop offset="0" stop-color="#3a74d0"/><stop offset="1" stop-color="#3a74d0" stop-opacity="0"/></linearGradient></defs>
    <circle cx="70" cy="80" r="46" fill="#ffffff12" stroke="#ffffff55" stroke-width="2" stroke-dasharray="4 7"/>
    <g class="sc-spark" stroke="#ffd54a" stroke-width="3.5" stroke-linecap="round"><path d="M70 24v-12"/><path d="M30 42l-8-8"/><path d="M110 42l8-8"/><path d="M14 80h-10"/><path d="M30 118l-8 8"/></g>
    <g class="sc-nut"><polygon points="90,80 80,97.3 60,97.3 50,80 60,62.7 80,62.7" fill="#c9d3de" stroke="#6f7f90" stroke-width="2.5" stroke-linejoin="round"/><circle cx="70" cy="80" r="8" fill="#5d6d7e"/><path d="M64 77a7 7 0 0 1 8-4" stroke="#aab6c3" stroke-width="2" fill="none"/></g>
    <g class="sc-wrench"><circle cx="70" cy="80" r="26" fill="none" stroke="#e3e9f0" stroke-width="9"/><circle cx="70" cy="80" r="21.5" fill="none" stroke="#9aa8b6" stroke-width="1.5"/><rect x="92" y="73" width="100" height="14" rx="7" fill="#e3e9f0"/><rect x="104" y="78" width="36" height="4" rx="2" fill="#b4c0cc"/>
      <rect x="180" y="63" width="44" height="34" rx="6" fill="url(#scSleeve)"/><rect x="174" y="59" width="10" height="42" rx="4" fill="#2b5cae"/><rect x="147" y="62" width="30" height="36" rx="9" fill="#d9851a"/>
      ${finger(144,61,38)}${finger(152,59,42)}${finger(160,59,42)}${finger(168,61,38)}<path d="M149 65q10-13 25-4" fill="none" stroke="#f0a030" stroke-width="9" stroke-linecap="round"/></g>
    <g class="sc-strain" stroke="#fff" stroke-width="2.5" stroke-linecap="round" fill="none"><path d="M148 44l-4-9"/><path d="M161 41v-10"/><path d="M174 44l4-9"/></g>
    <path class="sc-sweat" d="M192 44q-6 8 0 11q6-3 0-11z" fill="#9fd3ff"/>${check(190,34)}</svg>`;
  const engranajes=`<svg class="busy-scene scene-engranajes" viewBox="0 0 220 170" aria-hidden="true">
    <path class="sc-gear-a" style="transform-origin:85px 92px" fill-rule="evenodd" fill="#c9d3de" stroke="#6f7f90" stroke-width="2" d="${gearPath(85,92,38,12,8,11)}"/>
    <path class="sc-gear-b" style="transform-origin:130px 60px" fill-rule="evenodd" fill="#8fb3ea" stroke="#3a74d0" stroke-width="2" d="${gearPath(130,60,24,8,7,7)}"/>
    <rect x="150" y="96" width="44" height="58" rx="4" fill="#fff" stroke="#9aa8b6" stroke-width="2"/><rect x="157" y="104" width="22" height="6" rx="3" fill="#2458a6"/>
    ${[0,1,2,3].map(i=>`<rect class="sc-line" style="animation-delay:${i*.35}s" x="157" y="${116+i*9}" width="${i===3?18:30}" height="4" rx="2" fill="#b4c0cc"/>`).join('')}${check(190,34)}</svg>`;
  const blades=[0,60,120,180,240,300].map(a=>{const r=a*Math.PI/180;return `M110 102L${(110+18*Math.cos(r)).toFixed(1)} ${(102+18*Math.sin(r)).toFixed(1)}`}).join('');
  const camara=`<svg class="busy-scene scene-camara" viewBox="0 0 220 170" aria-hidden="true">
    <g class="sc-photo"><rect x="82" y="18" width="56" height="48" rx="3" fill="#fff" stroke="#9aa8b6" stroke-width="1.5"/><rect x="87" y="23" width="46" height="30" fill="#9fc3f0"/><path d="M87 53l14-14 10 9 8-6 14 11z" fill="#3a74d0"/><circle cx="124" cy="31" r="4" fill="#ffd54a"/></g>
    <rect x="70" y="44" width="42" height="22" rx="5" fill="#c9d3de"/><rect x="40" y="58" width="140" height="90" rx="14" fill="#e3e9f0" stroke="#9aa8b6" stroke-width="2"/>
    <rect class="sc-flash" x="146" y="68" width="20" height="12" rx="3" fill="#ffd54a"/><g class="sc-rays" stroke="#fff6a8" stroke-width="3" stroke-linecap="round"><path d="M156 60v-10"/><path d="M168 63l7-7"/><path d="M144 63l-7-7"/></g>
    <circle cx="110" cy="102" r="31" fill="#2c3a4a" stroke="#8796a6" stroke-width="6"/><g class="sc-aperture"><circle cx="110" cy="102" r="19" fill="#3f5b80"/><path d="${blades}" stroke="#2c3a4a" stroke-width="3"/><circle cx="110" cy="102" r="7" fill="#16222f"/></g><circle cx="99" cy="91" r="4.5" fill="#ffffffaa"/>
    ${check(190,34)}</svg>`;
  const portapapeles=`<svg class="busy-scene scene-portapapeles" viewBox="0 0 220 170" aria-hidden="true">
    <rect x="60" y="28" width="100" height="134" rx="10" fill="#e3e9f0" stroke="#9aa8b6" stroke-width="2"/><rect x="88" y="18" width="44" height="20" rx="6" fill="#8796a6"/>
    ${[62,88,114,140].map((y,i)=>`<rect x="74" y="${y-8}" width="16" height="16" rx="3" fill="#fff" stroke="#8796a6" stroke-width="1.5"/><rect x="98" y="${y-3}" width="${i%2?36:48}" height="6" rx="3" fill="#b4c0cc"/><path class="sc-tick" style="animation-delay:${i*.35}s" d="M77 ${y}l4 4l8-9" fill="none" stroke="#2fbf6f" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`).join('')}
    ${check(190,34)}</svg>`;
  window.mvfMiniLoader=()=>{const el=document.createElement('span');el.className='mini-loader';el.setAttribute('aria-hidden','true');el.innerHTML=`<svg viewBox="0 0 40 40"><path fill-rule="evenodd" fill="currentColor" d="${gearPath(20,20,18,8,5,6)}"/></svg>`;return el};
  const overlay=document.createElement('div');overlay.id='busyOverlay';overlay.hidden=true;overlay.dataset.scene='tuerca';overlay.setAttribute('role','status');overlay.setAttribute('aria-live','polite');overlay.innerHTML=`<div class="busy-card">${tuerca}${engranajes}${camara}${portapapeles}<strong id="busyText">Procesando…</strong><button type="button" id="busyLeave" hidden>Seguir en segundo plano</button></div>`;
  const viewer=document.createElement('dialog');viewer.id='photoViewer';viewer.setAttribute('aria-label','Fotografía ampliada');viewer.innerHTML='<button type="button" class="secondary" id="closePhoto">Cerrar ×</button><img id="viewerImage" alt="Fotografía del informe ampliada">';
  document.body.append(overlay,viewer);$('closePhoto').onclick=()=>viewer.close();viewer.addEventListener('close',()=>$('viewerImage').removeAttribute('src'));viewer.onclick=e=>{if(e.target===viewer)viewer.close()};
  $('toast').setAttribute('role','status');$('toast').setAttribute('aria-live','polite');
  new ResizeObserver(scalePreview).observe($('paper'));window.addEventListener('resize',scalePreview);
  showView('editor');updateSectionChecks();document.body.classList.add('mobile-ready');
})();
