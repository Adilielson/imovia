// Sem dados de exemplo. Este arquivo só limpa resíduos antigos do
// aparelho e não fornece imóvel, pessoa nem número algum.
(function () {
  'use strict';
  try {
    ['imovia.leads.v1', 'imovia.demo', 'imobri.demo'].forEach(function (k) {
      localStorage.removeItem(k);
    });
  } catch (e) {}
  try {
    if (window.indexedDB) indexedDB.deleteDatabase('imovia-demo');
  } catch (e) {}
})();
