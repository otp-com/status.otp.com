import { MS_PER_MINUTE, STALE_AFTER_MINUTES } from '../constants.js';

export const GENERATED_ATTRIBUTE = 'data-generated';
export const LOCAL_TIME_ATTRIBUTE = 'data-local';

export const CLIENT_SCRIPT = `(function () {
  var banner = document.querySelector('[${GENERATED_ATTRIBUTE}]');
  if (banner) {
    var generated = Date.parse(banner.getAttribute('${GENERATED_ATTRIBUTE}'));
    var limit = ${STALE_AFTER_MINUTES} * ${MS_PER_MINUTE};
    var check = function () {
      if (Date.now() - generated > limit) banner.hidden = false;
    };
    check();
    setInterval(check, ${MS_PER_MINUTE});
  }
  var format = new Intl.DateTimeFormat(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
  });
  var times = document.querySelectorAll('time[${LOCAL_TIME_ATTRIBUTE}]');
  for (var i = 0; i < times.length; i += 1) {
    var date = new Date(times[i].getAttribute('datetime'));
    if (!isNaN(date.getTime())) times[i].textContent = format.format(date);
  }
})();`;
