const logger = require('../../frontend/logger');
test('logs fixed events at appropriate levels', () => {
  const info = jest.spyOn(console, 'info').mockImplementation(() => {});
  const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const error = jest.spyOn(console, 'error').mockImplementation(() => {});
  logger.info('ready'); logger.warning('retry'); logger.error('failed');
  expect(info).toHaveBeenCalledWith('ready');
  expect(warn).toHaveBeenCalledWith('retry');
  expect(error).toHaveBeenCalledWith('failed');
  jest.restoreAllMocks();
});
