/** 公共文案：错误提示、通用按钮、日期/时间格式等。键名以 common. 开头 */
export default {
  'common.appName': 'Momo',
  'common.greeting': '你好，{name}',

  // 通用错误与提示
  'common.actionFailed': '操作失败',
  'common.unknown': '未知',
  'common.fetchUnsupported': '当前环境不支持 fetch',
  'common.sessionExpired': '登录已过期或凭证无效，请重新登录',
  'common.networkError': '网络或接口错误，请检查 API 地址是否正确',

  // 后端英文错误文案的中文翻译
  'common.error.invalidCredentials': '用户名或密码错误',
  'common.error.currentCredentialsIncorrect': '当前用户名或密码不正确',
  'common.error.newPasswordTooShort': '密码长度不能少于 8 位',
  'common.error.newPasswordDefaultOrUsername': '新密码不能使用默认密码或与用户名相同',
  'common.error.credentialsRequired': '请填写完整的用户名和密码',
  'common.error.credentialsFormat': '用户名和密码格式不正确',
  'common.error.ipBlockedAttempts': '登录失败次数过多，当前 IP 已被暂时封禁',
  'common.error.ipBlocked': '登录失败次数过多，当前 IP 已被暂时封禁',
  'common.error.invalidToken': '登录已过期或凭证无效，请重新登录',

  // API 地址与基础地址校验
  'common.apiUrlRequirement': '出于安全考虑，仅支持 https、与面板同源或本机 (localhost/127.0.0.1) 的地址',
  'common.baseUrl.error': 'API 地址必须是 http(s) 开头的完整地址',
  'common.baseUrl.tooLong': 'API 地址不能超过 {max} 个字符',

  // 密码策略
  'common.password.tooShort': '密码长度不能少于 {min} 位',
  'common.password.weak': '弱',
  'common.password.medium': '中',
  'common.password.strong': '强',
  'common.password.mismatch': '两次输入的密码不一致',
  'common.password.updateFailed': '密码更新失败',

  // 运行时信息与版本查询
  'common.runtime.invalidJson': '健康检查响应不是 JSON',
  'common.runtime.missingRuntime': '当前后端未返回部署方式',
  'common.version.missingVersion': '响应中缺少版本号',
  'common.version.checkFailed': '检查更新失败',

  // 图表
  'common.chart.noData': '暂无数据',
  'common.chart.commentCount': '评论数: {count}',
  'common.chart.donutAriaLabel': '评论状态分布环形图',
  'common.chart.lineAriaLabel': '评论趋势折线图',
  'common.chart.multiLineAriaLabel': '多序列趋势折线图',

  // 日期选择器
  'common.datePicker.selectDate': '选择日期',
  'common.datePicker.monthTitle': '{year}年{month}月',
  'common.datePicker.prevMonth': '上个月',
  'common.datePicker.nextMonth': '下个月',
  'common.datePicker.prevYear': '上一年',
  'common.datePicker.nextYear': '下一年',
  'common.datePicker.today': '今天',
  'common.datePicker.clear': '清除',
  'common.datePicker.weekday.mon': '一',
  'common.datePicker.weekday.tue': '二',
  'common.datePicker.weekday.wed': '三',
  'common.datePicker.weekday.thu': '四',
  'common.datePicker.weekday.fri': '五',
  'common.datePicker.weekday.sat': '六',
  'common.datePicker.weekday.sun': '日',

  // 下拉选择器
  'common.select.placeholder': '请选择',
  'common.select.empty': '无可选项',
};
