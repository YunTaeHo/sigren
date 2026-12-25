export const claudeLogin={
  id:'claude_login',
  launchArguments:[],
  environment:env=>env,
  checkArguments:['auth','status'],
  isSignedOut:error=>error?.code===1,
};
