/** 实例启动器显式开启；通用启动及缺少配置的实例默认关闭。 */
export function instanceFeatures(env: NodeJS.ProcessEnv = process.env) {
  return { personalAccounts: env.BBTRADING_PERSONAL_ACCOUNTS === "1" };
}
