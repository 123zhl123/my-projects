/** One line, with the user's text as the subject inside fixed instructions. */
export function avatarGenerationPrompt(description: string): string {
  const subject = description.replace(/\s+/g, ' ').trim()
  return [
    '使用图像生成工具，只创建一张图，然后停止。',
    '这是聊天应用中 AI 助手的头像，显示很小且裁剪为圆形，应在缩略图尺寸下仍一眼可辨。',
    `主题：${subject}`,
    '生成正方形 1:1 图片，主体居中并占画面大部分，背景简洁且延伸到边缘。',
    '除非主体指定其他艺术风格，否则使用风格化角色插画、清晰醒目的形状和有限配色。',
    '不画圆圈、徽章、边框或框架。不出现文字、字母、标志、水印或界面元素。',
    '不运行 shell 命令或编辑文件。'
  ].join(' ')
}
