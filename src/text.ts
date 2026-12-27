// 文案沿用微信版；这里只改平台做不到或本版砍掉的部分
import { TEXT as BASE } from "@wx/generated/text.ts";

const OVERRIDES: Record<string, string> = {
  "notice.memory_only": "当前环境不能保存项目，关闭后不保留",
  "projects.space_low": "已用 {used} MB，空间快满了。请删除不用的项目并清空回收站。",
  "work.geometry_changed": "建模引擎已更新，这个模型的尺寸有变化。原记录没有改动，请核对。",
  "work.still": "此设备无法显示可旋转的 3D 画面，尺寸不受影响。",
  "work.no_params": "这个模型没有可调参数。",
  "datause.local_title": "项目", "datause.local_text": "项目、操作历史和设置只保存在这台手机上，删除小工具或清理缓存后会丢失。",
  "datause.ai_title": "AI 对话", "datause.ai_text": "只有在你同意后，描述、最近的对话、当前建模代码和尺寸才会发给小红书内置大模型处理。可在“我的”中随时关闭。",
  "datause.album_title": "相册", "datause.album_text": "只在你点“保存到相册”时写入图片，只在你点“发笔记”时把选中的图片带到发布页。不读取相册里的内容。",
  "datause.account_title": "账号", "datause.account_text": "不获取你的昵称、头像、手机号等账号信息。",
  "work.unsaved": "未保存 · 第 {n} 步", "share.title": "分享图片", "share.current": "当前画面", "share.unavailable": "请在小红书 App 里使用", "share.post": "发笔记", "share.save": "保存到相册", "share.saved": "已保存到相册",
  "mark.exported": "已分享",
  "chat.notice": "内容由 AI 生成，请核对尺寸",
  "chat.consent_title": "使用 AI 对话",
  "chat.consent_mini": "你的描述、最近的对话、当前建模代码和尺寸会发给小红书内置大模型处理。可在“我的”中随时关闭。",
  "chat.error_topic": "模型太复杂，AI 改不了，请用参数或操作修改",
  "chat.error_limit": "今天的 AI 次数已用完，明天再试",
  "chat.error_upgrade": "AI 对话暂时不可用",
  "me.ai_hint": "描述和建模代码会发给小红书内置大模型",
  "notice.local_title": "项目只存在这台手机上",
  "notice.local_text": "清除小红书数据或删除小工具会清空全部项目。",
  "op.hole.tip": "在选中的面上打一个圆孔",
  "op.ground.tip": "让零件底部贴在地面上",
  "op.repair.tip": "修补模型的小破洞和重复面",
  "op.material.tip": "金属、塑料、陶瓷等显示效果，不影响尺寸",
};

export const TEXT: Record<string, string> = { ...BASE, ...OVERRIDES };
