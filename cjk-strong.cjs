// Marked normally treats punctuation touching a word as a delimiter boundary.
// Only supplement paired ** around punctuation in Chinese prose, not code.
module.exports = {
  name: 'cjkStrong',
  level: 'inline',
  tokenizer(src) {
    if (this.lexer.state.inRawBlock || !src.startsWith('**')) return
    const match = /^\*\*([^*`\n]+?)\*\*(?!\*)/u.exec(src)
    if (!match || /^\s|[\s\\]$/u.test(match[1]) || !/^\p{P}|\p{P}$/u.test(match[1])) return
    if (!/[\p{Script=Han}“”「」『』《》【】]/u.test(match[1])) return
    return { type: 'strong', raw: match[0], text: match[1], tokens: this.lexer.inlineTokens(match[1]) }
  }
}
