/** Shell and login page: sidebar, top bar, login, version/update, theme/toast, etc. Keys start with shell. */
export default {
  // Shell / sidebar
  'shell.layout.brand': 'Admin Console',
  'shell.layout.closeMenu': 'Close navigation menu',
  'shell.layout.openMenu': 'Open navigation menu',
  'shell.layout.viewOnGithub': 'View Momo-Backend on GitHub',
  'shell.layout.refreshData': 'Refresh data',
  'shell.layout.refresh': 'Refresh',
  'shell.layout.refreshPage': 'Refresh current page',
  'shell.layout.logout': 'Sign out',
  'shell.nav.stats': 'Statistics',
  'shell.nav.comments': 'Comments',
  'shell.nav.users': 'Users',
  'shell.nav.verifyRecords': 'Verification records',
  'shell.nav.mails': 'Mail',
  'shell.nav.settings': 'System settings',

  // Top bar titles
  'shell.pageTitle.comments': 'Comments',
  'shell.pageTitle.userComments': 'User details',
  'shell.pageTitle.basic': 'Basic settings',
  'shell.pageTitle.email': 'Notification settings',
  'shell.pageTitle.security': 'Access control',
  'shell.pageTitle.verify': 'Human verification',
  'shell.pageTitle.account': 'Account security',
  'shell.pageTitle.data': 'Data management',
  'shell.pageTitle.emoji': 'Emoji settings',
  'shell.pageTitle.link': 'Link security',
  'shell.pageTitle.avatar': 'Avatar settings',

  // Theme switcher
  'shell.theme.light': 'Light',
  'shell.theme.dark': 'Dark',
  'shell.theme.system': 'Follow system',
  'shell.theme.toggleTitle': 'Current theme: {current}. Click to switch to {next}',

  // Language switcher
  'shell.locale.label': 'Language',
  'shell.locale.toggleTitle': 'Current language: {current}. Click to switch to {next}',

  // Version badge
  'shell.version.viewGuide': 'View upgrade guide',
  'shell.version.updateAvailable': 'New version v{version} available',
  'shell.version.updateTitle': 'New version v{version} available. Click to view the upgrade guide',
  'shell.version.checking': 'Checking for updates...',
  'shell.version.clickToCheck': 'Click to check for updates',
  'shell.version.retry': 'Update check failed. Click to retry',

  // Batch action bar
  'shell.batch.selectedPrefix': 'Selected',
  'shell.batch.selectedSuffix': 'comments',
  'shell.batch.clear': 'Clear selection',
  'shell.batch.processing': 'Processing…',
  'shell.batch.approve': 'Approve selected',
  'shell.batch.pending': 'Move to pending',
  'shell.batch.delete': 'Delete selected',
  'shell.batch.exportCsv': 'Export CSV',
  'shell.batch.exportJson': 'Export JSON',

  // Login page
  'shell.login.title': 'Welcome to the admin console',
  'shell.login.apiUrl': 'Backend API address',
  'shell.login.username': 'Username',
  'shell.login.password': 'Password',
  'shell.login.clear': 'Clear',
  'shell.login.submitting': 'Signing in...',
  'shell.login.submit': 'Sign in',
  'shell.login.invalidApiUrl': 'Invalid API address: {requirement}',
  'shell.login.credentialsRequired': 'Please enter your username and password',
  'shell.login.welcomeBack': 'Welcome back',
  'shell.login.failed': 'Sign-in failed. Please check the configuration.',
  'shell.login.credentialsUpdated': 'Admin credentials updated. Please sign in again.',

  // First-login password change modal
  'shell.login.passwordModal.title': 'Security notice',
  'shell.login.passwordModal.description': 'For your account security, please update your credentials on first sign-in.',
  'shell.login.passwordModal.newUsernameLabel': 'Username (you may keep the current one)',
  'shell.login.passwordModal.newUsernamePlaceholder': 'New username',
  'shell.login.passwordModal.usernameHint': 'The current username is prefilled. Leave it unchanged to change only the password.',
  'shell.login.passwordModal.newPasswordLabel': 'New password',
  'shell.login.passwordModal.newPasswordPlaceholder': 'New password',
  'shell.login.passwordModal.showNewPassword': 'Show new password',
  'shell.login.passwordModal.hideNewPassword': 'Hide new password',
  'shell.login.passwordModal.rule': 'Password rules: at least {min} characters; cannot be the default password or the username; mixing uppercase, lowercase, numbers, and symbols is recommended',
  'shell.login.passwordModal.capsLock': 'Caps Lock is on',
  'shell.login.passwordModal.strengthLabel': 'Password strength: ',
  'shell.login.passwordModal.confirmPasswordLabel': 'Confirm new password',
  'shell.login.passwordModal.confirmPasswordPlaceholder': 'Confirm new password',
  'shell.login.passwordModal.showConfirmPassword': 'Show confirmation password',
  'shell.login.passwordModal.hideConfirmPassword': 'Hide confirmation password',
  'shell.login.passwordModal.submitting': 'Updating...',
  'shell.login.passwordModal.submit': 'Update credentials',
};
