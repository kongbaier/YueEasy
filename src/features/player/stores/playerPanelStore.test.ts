import { beforeEach, describe, expect, it } from 'vitest';
import { usePlayerPanelStore } from './playerPanelStore';

const reset = () => {
  usePlayerPanelStore.setState({
    phase: 'closed',
    exitPending: false,
    afterExit: null,
  });
};

describe('播放页面板退出命令', () => {
  beforeEach(reset);

  it('同一轮退出只受理一次，挡掉重复点击', () => {
    const store = usePlayerPanelStore.getState();
    store.open();

    expect(usePlayerPanelStore.getState().beginExit()).toBe(true);
    expect(usePlayerPanelStore.getState().beginExit()).toBe(false);
    expect(usePlayerPanelStore.getState().exitPending).toBe(true);

    usePlayerPanelStore.getState().startClosing();
    expect(usePlayerPanelStore.getState()).toMatchObject({
      phase: 'closing',
      exitPending: false,
    });
    expect(usePlayerPanelStore.getState().beginExit()).toBe(false);
  });

  it('退场中途重新打开会取消旧的退出受理并反向进场', () => {
    usePlayerPanelStore.setState({ phase: 'closing', exitPending: true });

    usePlayerPanelStore.getState().open();

    expect(usePlayerPanelStore.getState()).toMatchObject({
      phase: 'opening',
      exitPending: false,
    });
  });

  it('收尾只在退场动画结束时执行一次', () => {
    const store = usePlayerPanelStore.getState();
    let calls = 0;
    store.open();
    store.beginExit();
    store.scheduleAfterExit(() => {
      calls += 1;
    });
    store.startClosing();

    usePlayerPanelStore.getState().finishClosing();
    usePlayerPanelStore.getState().finishClosing();

    expect(calls).toBe(1);
    expect(usePlayerPanelStore.getState()).toMatchObject({
      phase: 'closed',
      exitPending: false,
      afterExit: null,
    });
  });
});
