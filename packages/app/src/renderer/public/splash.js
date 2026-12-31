// The loading page's line naming the deck being opened (decision 0047). A plain script, so it runs
// before the app's own script has loaded; main passes the file's name as ?deck=.
(function () {
  var name = new URLSearchParams(window.location.search).get('deck');
  var line = document.getElementById('splash-file');
  if (name && line) line.textContent = 'Opening ' + name;
})();
