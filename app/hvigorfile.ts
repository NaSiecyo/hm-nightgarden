// 工程级 Hvigor 构建脚本（HarmonyOS 6 / DevEco Studio 6.0 / API 20）
// 官方字段：项目根使用 appTasks，导出 { system, plugins }。
// 参考：harmonyos-guides/application-package-structure（hvigorfile.ts 章节）
import { appTasks } from '@ohos/hvigor-ohos-plugin';

export default {
  system: appTasks,
  plugins: []
};
