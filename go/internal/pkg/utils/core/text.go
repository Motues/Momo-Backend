// Package core 收敛跨领域共用的最小工具：Unicode 文本处理、SHA-256、
// 十进制整数解析。这里不依赖 utils 的其他子包，供 settings / security /
// comment / mail / verify 共享，避免为几个小函数制造包间循环依赖。
package core

import (
	"crypto/sha256"
	"encoding/hex"
	"strconv"
	"strings"
	"unicode/utf8"
)

// CountRunes 统计 Unicode 码点数（不是字节数）。
// 与 JS 侧的 countCodePoints 语义一致：成对的代理项在 UTF-16 里算一个码点，
// 在 Go 里一个 rune 也是一个码点。
func CountRunes(value string) int {
	return utf8.RuneCountInString(value)
}

// TruncateRunes 按 Unicode 码点截断（与 JS 侧的 truncateCodePoints 语义一致）。
//
// 不能按字节截：多字节字符被从中间切断会产出非法 UTF-8，与 Node/Worker 的结果不一致。
// 也不能让 JS 侧按 UTF-16 码元截：那可能切出孤立代理项，传到 Go 会变成 U+FFFD。
// 因此三端统一按**码点**截断，这是唯一能让三端逐字节一致的切法。
func TruncateRunes(value string, max int) string {
	if max <= 0 {
		return ""
	}
	count := 0
	for i := range value {
		if count == max {
			return value[:i]
		}
		count++
	}
	return value
}

// HtmlEscape HTML 转义（邮件模板注入防御）。
func HtmlEscape(s string) string {
	s = strings.ReplaceAll(s, "&", "&amp;")
	s = strings.ReplaceAll(s, "<", "&lt;")
	s = strings.ReplaceAll(s, ">", "&gt;")
	s = strings.ReplaceAll(s, "\"", "&quot;")
	s = strings.ReplaceAll(s, "'", "&#39;")
	return s
}

// Sha256Hex 十六进制 SHA-256。
func Sha256Hex(data string) string {
	sum := sha256.Sum256([]byte(data))
	return hex.EncodeToString(sum[:])
}

// ParseDecimalDays 解析「十进制、无符号、无小数、无单位」的整数（与 Node / Worker 的
// /^\d+$/ 逐字一致：`+5` / `-5` / `1e3` / `1.5` / `30d` 一律不认）。
//
// 全是数字但超出 int 范围时返回「大于上限」的哨兵值：JS 侧 Number(...) 会得到 1e20，
// 同样落在超上限分支（写入校验报错、读取归一化夹取到 3650）。
func ParseDecimalDays(text string) (int, bool) {
	if text == "" {
		return 0, false
	}
	for i := 0; i < len(text); i++ {
		if text[i] < '0' || text[i] > '9' {
			return 0, false
		}
	}
	days, err := strconv.Atoi(text)
	if err != nil {
		return int(^uint(0) >> 1), true
	}
	return days, true
}
