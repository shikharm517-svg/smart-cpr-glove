/* Live feedback feed — latest on top, color coded */
const Feedback = (() => {
  const ICON = { good: '✅', warn: '⚠️', bad: '❌', info: 'ℹ️', idle: '💤' };
  let feed;

  function init() {
    feed = document.getElementById('feedbackFeed');
  }

  function stamp() {
    return new Date().toTimeString().slice(0, 8);
  }

  function push(status, text) {
    if (!feed) return;
    const div = document.createElement('div');
    div.className = 'feed-item ' + (status || 'info');
    const icon = ICON[status] || ICON.info;
    div.innerHTML = `<span class="ts">${stamp()}</span><span>${icon} ${text}</span>`;
    feed.prepend(div);
    while (feed.children.length > 40) feed.removeChild(feed.lastChild);
  }

  function clear() {
    if (feed) feed.innerHTML = '';
  }

  return { init, push, clear };
})();
