(function () {
  try {
    var p = localStorage.getItem('kinetic-theme') || 'system'
    var dark = p === 'dark' || (p === 'system' && matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.classList.toggle('dark', dark)
  } catch (e) {}
})()
