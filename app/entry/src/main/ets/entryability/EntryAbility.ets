/**
 * 《夜圃》UIAbility 入口（Stage 模型）
 *
 * 官方 API 查证（01-architecture.md §0.1 V5 / §0.2 D-09）：
 *   UIAbility 生命周期 onCreate / onWindowStageCreate / onForeground / onBackground /
 *   onWindowStageDestroy / onDestroy；windowStage.loadContent('pages/Index', callback)。
 *   main_pages.json 首项为 "pages/Index"（不带 .ets）。
 *
 * 【S10 横切】前后台信号经纯 ArkTS 的 LifecycleBus 单例转发给 GameController，
 *   不依赖 @StorageLink / @Watch / emitter（签名未逐项核实，ADR-006）。
 *   失焦 → 自动 PAUSED、冻结 tick 与渲染、无离线光露（EC-08 / AC-04）。
 */
import { UIAbility, Want, AbilityConstant } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { LifecycleBus, AppPhase } from '../game/lifecycle';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    // 数据表为编译期常量、零外部资源，BOOT 无需异步加载
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err) {
        // 加载失败仅记录；不引入未核实的日志 API（hilog 调用保持最小）
        console.error('YEPU loadContent failed: ' + err.code);
      }
    });
  }

  onForeground(): void {
    LifecycleBus.getInstance().notify(AppPhase.FOREGROUND);
  }

  onBackground(): void {
    LifecycleBus.getInstance().notify(AppPhase.BACKGROUND);
  }

  onWindowStageDestroy(): void {
    LifecycleBus.getInstance().notify(AppPhase.BACKGROUND);
  }

  onDestroy(): void {
    // GameController.destroy() 由 Index.aboutToDisappear 调用，此处不重复释放
  }
}
