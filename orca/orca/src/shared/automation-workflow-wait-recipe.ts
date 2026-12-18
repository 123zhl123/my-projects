/** One workflow-wait recipe for bot rules and trigger-options, including the post-save fallback. */
export function workflowWaitRecipe(orca: string): string {
  return [
    '等待一次 GitHub Actions 运行时，先确认 trigger-options 列出了 github.workflow_finished；否则只能提供按期限提醒，不承诺监控完成。保存前先选定过滤条件；仅关注失败时使用 contains="[conclusion=failure]"。',
    '用 `gh workflow run <workflow> -R github.com/<owner/repo> --ref <ref>` 触发，有精确运行链接时使用该链接。',
    '触发成功但未返回链接时，说明尚未创建等待，并请用户提供精确链接；只有本次触发已提供且显示在 run-name 中的唯一输入才能用于找回链接，使用 `gh run list -R github.com/<owner/repo>` 完整检索触发时间窗口。',
    '没有匹配、多条匹配或检索不完整时均不创建等待；绝不选择最近一次运行，也不为获取链接重复触发。',
    '以精确运行链接指向的仓库为准，保留运行 ID、`gh api --hostname github.com repos/<owner>/<repo> --jq "{id,full_name}"` 返回的不可变仓库 ID，以及所保存规则的 GitHub 仓库引用；不得从主目录或其他检出推测仓库。',
    `先构造完整 --on 规则：关注任何结果时用 github.workflow_finished run=<link> 且不带 contains=；否则保存前加上已选的 contains=。执行 \`${orca} automations create --bot <you> --name "运行 <id>" --once --by <预计完成时间加余量> --on "<选定的完整规则>" --prompt "<运行 ID、不可变仓库 ID、完整且准确的 --on 规则，以及期限处理说明>"\`。保留返回的等待 ID，并确认保存的仓库引用对应同一仓库 ID；无法核实身份时保留等待并说明不确定性。`,
    '保存失败时，说明没有创建等待；不要声称已开始监控。',
    '保存后只检查一次：先用 `gh api --hostname github.com repositories/<repo-id> --jq .full_name` 解析同一仓库 ID，再运行 `gh run view <id> -R github.com/<该仓库 ID 返回的名称> --json status,conclusion`。',
    `仅当 status 为 completed 且能确认匹配已保存的过滤条件时，报告结果并用 \`${orca} automations remove <wait-id>\` 移除该等待 ID：无 contains 过滤时所有完成结论均匹配；过滤条件恰为 [conclusion=<value>] 时，按不区分大小写的结论匹配。`,
    '结论不匹配（例如仅等失败却得到成功）、运行未结束、查询或读取出错、被过滤的结论缺失或未知时，保留等待及期限，以便期限前后续匹配的重新运行仍能触发。',
    '其他 contains= 文本均保留等待：仅 status/conclusion 无法复现完整事件文本，因此不能据此声称匹配完成或移除等待。',
    '保存的提示词须保留运行与仓库 ID 及准确的 --on 规则，包括 contains= 是否省略或其字面值：事件唤醒时报告匹配事件；期限唤醒时用同一仓库范围和过滤条件检查，不匹配或无法确认时说明期限已到且未确认有匹配的完成结果。',
    '保存后会在匹配完成或期限到达时唤醒；期限唤醒并不证明过滤条件已匹配。'
  ].join(' ')
}
