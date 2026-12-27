/* Imobri · movimento GSAP aprovado pelo Adilielson em 27/12/2026.
   Personalidade premium e contida: entrada desacelerando, durações
   curtas, stagger total abaixo de meio segundo, só transform e
   opacidade. Sem GSAP ou com movimento reduzido, a página fica
   parada e completa, nada depende da animação para aparecer. */
(function () {
  'use strict';
  if (!window.gsap) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var gsap = window.gsap;
  if (window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);

  function revelar(alvos, opcoes) {
    var els = gsap.utils.toArray(alvos);
    if (!els.length) return;
    var cfg = Object.assign({
      y: 22, autoAlpha: 0, duration: 0.48, ease: 'power3.out',
      stagger: 0.06, clearProps: 'transform,opacity,visibility'
    }, opcoes || {});
    if (window.ScrollTrigger && cfg.scroll !== false) {
      cfg.scrollTrigger = { trigger: els[0], start: 'top 90%', once: true };
    }
    delete cfg.scroll;
    gsap.from(els, cfg);
  }

  /* Entrada da home: título, busca e atalhos em uma sequência só. */
  var tl = gsap.timeline({ defaults: { ease: 'power3.out' } });
  tl.from('.heroInner > *', { y: 20, autoAlpha: 0, duration: 0.52, stagger: 0.08, clearProps: 'transform,opacity,visibility' })
    .from('.olxHome > *', { y: 16, autoAlpha: 0, duration: 0.42, stagger: 0.06, clearProps: 'transform,opacity,visibility' }, '-=0.24')
    .from('.olxNav', { y: 26, autoAlpha: 0, duration: 0.4, clearProps: 'transform,opacity,visibility' }, '-=0.2');

  /* Seções revelando no scroll, uma vez cada. */
  revelar('.benefitGrid > *');
  revelar('.bentoCard');
  revelar('.trustCard', { y: 26, duration: 0.55, stagger: 0 });
  revelar('.popularGrid > *');
  revelar('.plans > *');

  /* Cartões da vitrine: nascem do portal.js, então observa a grade.
     Anima só cartão novo, sem repetir nos que já estavam. */
  var grade = document.getElementById('results');
  if (grade) {
    var animarCartoes = function () {
      var novos = grade.querySelectorAll('.publicCard:not([data-motion])');
      if (!novos.length) return;
      novos.forEach(function (c) { c.setAttribute('data-motion', '1'); });
      gsap.from(novos, {
        y: 20, autoAlpha: 0, duration: 0.4, ease: 'power3.out',
        stagger: 0.055, clearProps: 'transform,opacity,visibility'
      });
    };
    animarCartoes();
    new MutationObserver(animarCartoes).observe(grade, { childList: true });
  }

  /* Coração de favorito com retorno elástico, sem travar o toque. */
  document.addEventListener('click', function (ev) {
    var btn = ev.target.closest ? ev.target.closest('.olxCoracao') : null;
    if (!btn) return;
    gsap.fromTo(btn, { scale: 0.8 }, { scale: 1, duration: 0.34, ease: 'back.out(2.2)', clearProps: 'transform' });
  }, true);
})();
