/** Common copy: error messages, shared buttons, date/time formatting, etc. Keys start with common. */
export default {
  'common.appName': 'Momo',
  'common.greeting': 'Hello, {name}',

  // Common errors and notices
  'common.actionFailed': 'Operation failed',
  'common.unknown': 'Unknown',
  'common.fetchUnsupported': 'fetch is not supported in this environment',
  'common.sessionExpired': 'Your session has expired or the credentials are invalid. Please sign in again.',
  'common.networkError': 'Network or API error. Please check that the API address is correct.',

  // English translations of backend error messages
  'common.error.invalidCredentials': 'Incorrect username or password',
  'common.error.currentCredentialsIncorrect': 'The current username or password is incorrect',
  'common.error.newPasswordTooShort': 'Password must be at least 8 characters',
  'common.error.newPasswordDefaultOrUsername': 'The new password cannot be the default password or the same as the username',
  'common.error.credentialsRequired': 'Please enter both username and password',
  'common.error.credentialsFormat': 'Invalid username or password format',
  'common.error.ipBlockedAttempts': 'Too many failed sign-in attempts. This IP address is temporarily blocked.',
  'common.error.ipBlocked': 'Too many failed sign-in attempts. This IP address is temporarily blocked.',
  'common.error.invalidToken': 'Your session has expired or the credentials are invalid. Please sign in again.',

  // API address and base URL validation
  'common.apiUrlRequirement': 'For security, only https, same-origin, or local (localhost/127.0.0.1) addresses are supported',
  'common.baseUrl.error': 'The API address must be a full http(s) URL',
  'common.baseUrl.tooLong': 'The API address cannot exceed {max} characters',

  // Password policy
  'common.password.tooShort': 'Password must be at least {min} characters',
  'common.password.weak': 'Weak',
  'common.password.medium': 'Medium',
  'common.password.strong': 'Strong',
  'common.password.mismatch': 'The two passwords do not match',
  'common.password.updateFailed': 'Failed to update password',

  // Runtime info and version checks
  'common.runtime.invalidJson': 'Health check response is not JSON',
  'common.runtime.missingRuntime': 'The backend did not report its deployment mode',
  'common.version.missingVersion': 'Version number is missing from the response',
  'common.version.checkFailed': 'Failed to check for updates',

  // Charts
  'common.chart.noData': 'No data yet',
  'common.chart.commentCount': 'Comments: {count}',
  'common.chart.donutAriaLabel': 'Comment status distribution donut chart',
  'common.chart.lineAriaLabel': 'Comment trend line chart',
  'common.chart.multiLineAriaLabel': 'Multi-series trend line chart',

  // Date picker
  'common.datePicker.selectDate': 'Select a date',
  'common.datePicker.monthTitle': '{month}/{year}',
  'common.datePicker.prevMonth': 'Previous month',
  'common.datePicker.nextMonth': 'Next month',
  'common.datePicker.prevYear': 'Previous year',
  'common.datePicker.nextYear': 'Next year',
  'common.datePicker.today': 'Today',
  'common.datePicker.clear': 'Clear',
  'common.datePicker.weekday.mon': 'Mon',
  'common.datePicker.weekday.tue': 'Tue',
  'common.datePicker.weekday.wed': 'Wed',
  'common.datePicker.weekday.thu': 'Thu',
  'common.datePicker.weekday.fri': 'Fri',
  'common.datePicker.weekday.sat': 'Sat',
  'common.datePicker.weekday.sun': 'Sun',

  // Select menu
  'common.select.placeholder': 'Select an option',
  'common.select.empty': 'No options available',
};
