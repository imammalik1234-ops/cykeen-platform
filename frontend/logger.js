/** Log fixed event names only; callers must not pass credentials or task text. */
const logger = {
  info: event => console.info(event),
  warning: event => console.warn(event),
  error: event => console.error(event),
};
if (typeof module !== 'undefined') module.exports = logger;
