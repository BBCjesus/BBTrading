/** BB 自用版不设置投资建议关键词或正则拦截；其他校验由各自模块负责。 */
export const FINANCE_GATE = {
  enabled: false,
  patterns: [],
  regexps: [],
  exemptLines: [],
  mentionableInStage: [],
  probeLine: "",
};
