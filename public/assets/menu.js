/* Menu principal : burger sur mobile, sous-menus au clic */
(function(){var b=document.querySelector('.mp-burger'),l=document.getElementById('mp-liste');
if(b&&l){b.addEventListener('click',function(){var o=b.getAttribute('aria-expanded')==='true';b.setAttribute('aria-expanded',String(!o));l.classList.toggle('ouvert',!o);});}
document.querySelectorAll('.mp-ouvrir').forEach(function(x){x.addEventListener('click',function(){var o=x.getAttribute('aria-expanded')==='true';document.querySelectorAll('.mp-ouvrir').forEach(function(y){y.setAttribute('aria-expanded','false');y.parentNode.classList.remove('ouvert');});if(!o){x.setAttribute('aria-expanded','true');x.parentNode.classList.add('ouvert');}});});
document.addEventListener('keydown',function(e){if(e.key==='Escape'){document.querySelectorAll('.mp-item.ouvert').forEach(function(i){i.classList.remove('ouvert');i.querySelector('.mp-ouvrir').setAttribute('aria-expanded','false');});}});})();
