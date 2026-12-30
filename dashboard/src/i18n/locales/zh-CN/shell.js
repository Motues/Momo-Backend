/** 外壳与登录页：侧边栏、顶栏、登录、版本/更新、Theme/Toast 等。键名以 shell. 开头 */
export default {
  // 外壳 / 侧边栏
  'shell.layout.brand': '管理后台',
  'shell.layout.closeMenu': '关闭导航菜单',
  'shell.layout.openMenu': '打开导航菜单',
  'shell.layout.viewOnGithub': '在 GitHub 上查看 Momo-Backend',
  'shell.layout.refreshData': '刷新数据',
  'shell.layout.refresh': '刷新',
  'shell.layout.refreshPage': '刷新当前页面',
  'shell.layout.logout': '退出登录',
  'shell.nav.stats': '数据统计',
  'shell.nav.comments': '评论管理',
  'shell.nav.users': '用户列表',
  'shell.nav.verifyRecords': '认证记录',
  'shell.nav.mails': '邮件管理',
  'shell.nav.settings': '系统设置',

  // 顶栏标题
  'shell.pageTitle.comments': '评论列表',
  'shell.pageTitle.userComments': '用户详情',
  'shell.pageTitle.basic': '基本设置',
  'shell.pageTitle.email': '通知设置',
  'shell.pageTitle.security': '访问控制',
  'shell.pageTitle.verify': '人机验证',
  'shell.pageTitle.account': '账户安全',
  'shell.pageTitle.data': '数据管理',
  'shell.pageTitle.emoji': '表情设置',
  'shell.pageTitle.link': '链接安全',
  'shell.pageTitle.avatar': '头像设置',

  // 主题切换
  'shell.theme.light': '浅色',
  'shell.theme.dark': '深色',
  'shell.theme.system': '跟随系统',
  'shell.theme.toggleTitle': '当前主题：{current}，点击切换为{next}',

  // 语言切换
  'shell.locale.label': '语言',
  'shell.locale.toggleTitle': '当前语言：{current}，点击切换为{next}',

  // 版本徽标
  'shell.version.viewGuide': '查看升级指南',
  'shell.version.updateAvailable': '发现新版本 v{version}',
  'shell.version.updateTitle': '发现新版本 v{version}，点击查看升级指南',
  'shell.version.checking': '正在检查更新...',
  'shell.version.clickToCheck': '点击检查更新',
  'shell.version.retry': '检查更新失败，点击重试',

  // 批量操作栏
  'shell.batch.selectedPrefix': '已选择',
  'shell.batch.selectedSuffix': '条',
  'shell.batch.clear': '取消选择',
  'shell.batch.processing': '处理中…',
  'shell.batch.approve': '批量通过',
  'shell.batch.pending': '打回待审',
  'shell.batch.delete': '批量删除',
  'shell.batch.exportCsv': '导出 CSV',
  'shell.batch.exportJson': '导出 JSON',

  // 登录页
  'shell.login.title': '欢迎登录管理系统',
  'shell.login.apiUrl': '后端 API 地址',
  'shell.login.username': '用户名',
  'shell.login.password': '密码',
  'shell.login.clear': '清除',
  'shell.login.submitting': '验证中...',
  'shell.login.submit': '登录',
  'shell.login.invalidApiUrl': 'API 地址无效：{requirement}',
  'shell.login.credentialsRequired': '请填写用户名和密码',
  'shell.login.welcomeBack': '欢迎回来',
  'shell.login.failed': '登录失败，请检查配置',
  'shell.login.credentialsUpdated': '管理员凭据已更新，请重新登录',

  // 首次登录改密弹窗
  'shell.login.passwordModal.title': '安全保护',
  'shell.login.passwordModal.description': '为了您的账户安全，初次登录请更新您的凭据。',
  'shell.login.passwordModal.newUsernameLabel': '用户名（可保留当前用户名）',
  'shell.login.passwordModal.newUsernamePlaceholder': '新用户名',
  'shell.login.passwordModal.usernameHint': '已填入当前用户名，保留不改即可只修改密码。',
  'shell.login.passwordModal.newPasswordLabel': '新密码',
  'shell.login.passwordModal.newPasswordPlaceholder': '新密码',
  'shell.login.passwordModal.showNewPassword': '显示新密码',
  'shell.login.passwordModal.hideNewPassword': '隐藏新密码',
  'shell.login.passwordModal.rule': '密码规则：至少 {min} 位，不能使用默认密码或用户名，建议混合大小写字母、数字与符号',
  'shell.login.passwordModal.capsLock': '大写锁定已开启',
  'shell.login.passwordModal.strengthLabel': '密码强度：',
  'shell.login.passwordModal.confirmPasswordLabel': '确认新密码',
  'shell.login.passwordModal.confirmPasswordPlaceholder': '确认新密码',
  'shell.login.passwordModal.showConfirmPassword': '显示确认密码',
  'shell.login.passwordModal.hideConfirmPassword': '隐藏确认密码',
  'shell.login.passwordModal.submitting': '正在更新...',
  'shell.login.passwordModal.submit': '确认更新',
};
