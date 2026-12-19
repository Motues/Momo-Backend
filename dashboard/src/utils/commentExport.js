/** 管理端批量导出选中评论：CSV / JSON 生成（纯函数，便于测试） */
const CSV_COLUMNS = [
  ['id', 'id'],
  ['pubDate', 'pubDate'],
  ['postSlug', 'postSlug'],
  ['author', 'author'],
  ['email', 'email'],
  ['url', 'url'],
  ['ipAddress', 'ipAddress'],
  ['os', 'os'],
  ['browser', 'browser'],
  ['contentText', 'contentText'],
  ['status', 'status'],
  ['likeCount', 'likeCount'],
]

const csvCell = (value) => {
  const text = value === undefined || value === null ? '' : String(value)
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

export const buildCommentsCsv = (comments = []) => {
  const header = CSV_COLUMNS.map(([, label]) => label).join(',')
  const rows = comments.map((comment) =>
    CSV_COLUMNS.map(([key]) => csvCell(comment?.[key])).join(',')
  )
  return [header, ...rows].join('\n')
}

export const buildCommentsJson = (comments = [], exportedAt = new Date()) => ({
  exportedAt: exportedAt instanceof Date ? exportedAt.toISOString() : String(exportedAt),
  type: 'comments',
  total: comments.length,
  comments: comments.map((comment) => ({
    id: comment?.id,
    pubDate: comment?.pubDate,
    postSlug: comment?.postSlug,
    author: comment?.author,
    email: comment?.email,
    url: comment?.url || undefined,
    ipAddress: comment?.ipAddress || '',
    os: comment?.os || '',
    browser: comment?.browser || '',
    contentText: comment?.contentText || '',
    contentHtml: comment?.contentHtml || '',
    status: comment?.status,
    likeCount: Number(comment?.likeCount) || 0,
  })),
})

export const buildCommentExportFile = (format, comments = []) => {
  if (format === 'json') {
    return {
      content: JSON.stringify(buildCommentsJson(comments), null, 2),
      mime: 'application/json',
      extension: 'json',
    }
  }
  return {
    content: buildCommentsCsv(comments),
    mime: 'text/csv;charset=utf-8',
    extension: 'csv',
  }
}
