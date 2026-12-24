/* Session panel — duration, counts, averages, best/lowest */
const SessionUI = (() => {
  const mmss = (s) => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');

  function update(sess) {
    document.getElementById('sessDuration').textContent = mmss(sess.duration || 0);
    document.getElementById('sessCount').textContent = sess.totalCompressions || 0;
    document.getElementById('sessAvgDepth').textContent = (sess.avgDepth || 0).toFixed(1) + ' cm';
    document.getElementById('sessAvgRate').textContent = (sess.avgRate || 0) + ' CPM';
    document.getElementById('sessBest').textContent = sess.bestScore || 0;
    document.getElementById('sessLowest').textContent = sess.lowestScore || 0;
  }

  function reset() {
    update({ duration: 0, totalCompressions: 0, avgDepth: 0, avgRate: 0, bestScore: 0, lowestScore: 0 });
  }

  return { update, reset };
})();
