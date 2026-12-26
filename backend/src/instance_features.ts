/** 公开精简版不提供个人账户，旧实例环境开关不能重新开启。 */
export function instanceFeatures(_env: NodeJS.ProcessEnv = process.env) {
  return { personalAccounts: false };
}
