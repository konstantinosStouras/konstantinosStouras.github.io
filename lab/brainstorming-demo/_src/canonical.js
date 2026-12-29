// Firebase issues a platform alias for every Hosting site. Keep one review URL.
if (location.hostname === 'brainstorming-demo.firebaseapp.com') {
  location.replace('https://brainstorming-demo.web.app/' + (location.pathname==='/demo.html'?'demo.html':'') + location.hash)
}
