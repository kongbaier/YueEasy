import {
  Check,
  Database,
  Headphones,
  Info,
  LogOut,
  Palette,
  RefreshCw,
  User,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useEffectOnActive } from 'keepalive-for-react';
import { usePageTitle } from '@/app/layout/PageTitleContext';
import {
  useAppearanceSetting,
  usePlayerSetting,
} from '@/shared/hooks/useSetting';
import { useScrollMemory } from '@/shared/hooks/useScrollMemory';
import { usePrefersReducedMotion } from '@/shared/hooks/usePrefersReducedMotion';
import { cn } from '@/shared/utils/cn';
import { useSettingsViewModel } from './hooks/useSettingsViewModel';
import { toast } from '@/shared/lib/toast';
import { formatBytes } from '@/shared/utils/format';
import {
  AUDIO_CACHE_LIMIT_OPTIONS,
  AUDIO_QUALITY_OPTIONS,
  audioQualityLabel,
} from '@/shared/constants/player';
import type { AudioQuality, Theme } from '@/shared/types/settings';
import { Button } from '@/shared/ui/button';
import { RadioGroup } from '@/shared/ui/radio-group';
import { Select } from '@/shared/ui/select';
import { Switch } from '@/shared/ui/switch';
import { DecodedImage } from '@/shared/ui/image';
import { ScrollArea } from '@/shared/ui/scroll-area';
import { Effect, type WindowsEffect } from '@/shared/types/effect';

const labels: Record<Theme, string> = {
  system: '系统',
  light: '浅色',
  dark: '深色',
};

const windowsEffectLabels: Record<WindowsEffect, string> = {
  [Effect.Mica]: 'Mica',
  [Effect.Tabbed]: 'Mica Alt',
  [Effect.Acrylic]: 'Acrylic',
};

const SECTIONS = [
  { id: 'appearance', label: '外观', icon: Palette },
  { id: 'account', label: '账户', icon: User },
  { id: 'playback', label: '播放', icon: Headphones },
  { id: 'cache', label: '缓存', icon: Database },
  { id: 'about', label: '关于', icon: Info },
] as const;

type SectionId = (typeof SECTIONS)[number]['id'];
// 吸顶导航高度 + 上边距：滚动定位时让目标卡片的顶边落在这条线以下
const SCROLL_SPY_OFFSET = 24;

export default function Settings() {
  usePageTitle('设置', { root: true });
  const scrollRef = useScrollMemory();
  const reduceMotion = usePrefersReducedMotion();
  const [activeSection, setActiveSection] = useState<SectionId>('appearance');
  const sectionRefs = useRef<Partial<Record<SectionId, HTMLDivElement | null>>>(
    {},
  );
  // 点击导航后的平滑滚动期间不让 scroll spy 把高亮扫过中间分区：
  // 锁到滚到目标位置（或被用户滚轮打断）为止
  const spyLockedRef = useRef(false);
  const jumpTargetRef = useRef(0);
  const [theme, setTheme] = useAppearanceSetting('theme');
  const [windowEffect, setWindowEffectState] =
    useAppearanceSetting('windowEffect');
  const [closeBehavior, setCloseBehavior] =
    useAppearanceSetting('closeBehavior');
  const closeToTray = closeBehavior === 'hide';
  const [playerBarPosition, setPlayerBarPosition] =
    usePlayerSetting('playerBarPosition');
  const floatingPlayerBar = playerBarPosition === 'main';
  const [savePlaybackHistory, setSavePlaybackHistory] = usePlayerSetting(
    'savePlaybackHistory',
  );
  const [audioCacheLimitMB, setAudioCacheLimitMB] =
    usePlayerSetting('audioCacheLimitMB');
  const [audioQuality, setAudioQuality] = usePlayerSetting('audioQuality');
  const audioQualityOption = AUDIO_QUALITY_OPTIONS.find(
    (o) => o.value === audioQuality,
  );
  const {
    isLoggedIn,
    nickname,
    avatarUrl,
    userId,
    logout,
    openLogin,
    cacheCount,
    audioCache,
    audioCacheDir,
    updateStatus,
    update,
    downloadProgress,
    appVersion,
    handleEffectChange: applyWindowEffect,
    handleClearCache: clearCache,
    handleClearAudioCache: clearAudioCache,
    handleCheckUpdate: checkUpdate,
    handleDownloadAndInstall,
  } = useSettingsViewModel();

  const handleClearCache = async () => {
    try {
      await clearCache();
      toast.success('缓存已清除');
    } catch {
      toast.error('清除缓存失败');
    }
  };

  const handleClearAudioCache = async () => {
    try {
      await clearAudioCache();
      toast.success('音频缓存已清除');
    } catch {
      toast.error('清除音频缓存失败');
    }
  };

  const handleEffectChange = async (effect: WindowsEffect) => {
    setWindowEffectState(effect);
    const ok = await applyWindowEffect(effect);
    if (!ok) {
      setWindowEffectState(Effect.Mica);
      toast.error('该效果不可用，已恢复为 Mica');
    }
  };

  const handleCloseToTrayChange = (checked: boolean) => {
    setCloseBehavior(checked ? 'hide' : 'quit');
  };

  const handleCheckUpdate = async () => {
    try {
      await checkUpdate();
    } catch {
      toast.error('检查更新失败，请检查网络连接');
    }
  };

  const handleDownload = async () => {
    try {
      await handleDownloadAndInstall();
    } catch {
      toast.error('下载失败，请重试');
    }
  };

  // 滚动高亮当前分区（KeepAlive 页：首次渲染与重新激活时都要同步）
  useEffectOnActive(() => {
    const scroller = scrollRef.current?.getScrollElement();
    if (!scroller) return;

    const update = () => {
      if (spyLockedRef.current) {
        if (Math.abs(scroller.scrollTop - jumpTargetRef.current) > 1) return;
        spyLockedRef.current = false;
      }
      const top = scroller.getBoundingClientRect().top;
      let current: SectionId = SECTIONS[0].id;
      for (const section of SECTIONS) {
        const el = sectionRefs.current[section.id];
        if (!el) continue;
        if (el.getBoundingClientRect().top - top <= SCROLL_SPY_OFFSET) {
          current = section.id;
        }
      }
      setActiveSection(current);
    };

    const unlock = () => {
      spyLockedRef.current = false;
    };

    update();
    scroller.addEventListener('scroll', update, { passive: true });
    scroller.addEventListener('wheel', unlock, { passive: true });
    scroller.addEventListener('pointerdown', unlock, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', update);
      scroller.removeEventListener('wheel', unlock);
      scroller.removeEventListener('pointerdown', unlock);
    };
  }, []);

  const jumpTo = (id: SectionId) => {
    const scroller = scrollRef.current?.getScrollElement();
    const el = sectionRefs.current[id];
    if (!scroller || !el) return;
    setActiveSection(id);
    // 直接驱动页面自己的 ScrollArea（而不是 scrollIntoView）：导航在滚动容器外部，
    // 目标位置按两边的实际视口差换算，并夹到可滚范围内（底部卡片滚不到顶端）。
    const rawTop =
      el.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop;
    const top = Math.max(
      0,
      Math.min(rawTop, scroller.scrollHeight - scroller.clientHeight),
    );
    if (!reduceMotion && Math.abs(scroller.scrollTop - top) > 1) {
      spyLockedRef.current = true;
      jumpTargetRef.current = top;
    }
    scroller.scrollTo({
      top,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  };

  return (
    <div className="h-full flex flex-col">
      <nav
        aria-label="设置分区"
        className="px-6 mb-3 flex flex-wrap items-center gap-1 rounded-lg animate-content-enter"
        data-focus-zone
      >
        {SECTIONS.map(({ id, label, icon: Icon }) => {
          const active = activeSection === id;
          return (
            <button
              aria-current={active ? 'true' : undefined}
              className={cn(
                'flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors duration-83 ease-out',
                active
                  ? 'bg-primary/10 text-primary'
                  : 'text-muted-foreground hover:bg-surface-hover hover:text-foreground',
              )}
              key={id}
              onClick={() => jumpTo(id)}
              type="button"
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          );
        })}
      </nav>

      <ScrollArea
        className="flex-1 w-full mx-auto px-6 pb-3 animate-content-enter"
        pageScroll
        ref={scrollRef}
      >
        <div className="space-y-5 sm:space-y-6">
          <SectionCard
            sectionRef={(el) => {
              sectionRefs.current.appearance = el;
            }}
            style={{ animationDelay: '0ms' }}
          >
            <SectionTitle icon={Palette}>外观</SectionTitle>
            <div className="divide-y divide-border/30">
              <Row label="主题">
                <RadioGroup.Root
                  onValueChange={(v) => setTheme(v as Theme)}
                  value={theme}
                >
                  {Object.entries(labels).map(([value, label]) => (
                    <RadioGroup.Item key={value} value={value}>
                      {label}
                    </RadioGroup.Item>
                  ))}
                </RadioGroup.Root>
              </Row>
              <Row description="Windows 窗口材质效果" label="窗口效果">
                <Select.Root
                  onValueChange={(v) => handleEffectChange(v as WindowsEffect)}
                  value={windowEffect}
                >
                  <Select.Trigger className="w-30">
                    <Select.Value>
                      {windowsEffectLabels[windowEffect]}
                    </Select.Value>
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner>
                      <Select.Popup>
                        <Select.List className="space-y-0.5">
                          {Object.entries(windowsEffectLabels).map(
                            ([value, label]) => (
                              <Select.Item key={value} value={value}>
                                <Select.ItemText>{label}</Select.ItemText>
                                <Select.ItemIndicator>
                                  <Check className="size-4" />
                                </Select.ItemIndicator>
                              </Select.Item>
                            ),
                          )}
                        </Select.List>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              </Row>
              <Row label="关闭时隐藏窗口">
                <Switch
                  checked={closeToTray}
                  onCheckedChange={handleCloseToTrayChange}
                />
              </Row>
              <Row
                description="开启后播放栏以悬浮胶囊形式置于主区域底部；关闭则横跨全局底部"
                label="播放栏浮动"
              >
                <Switch
                  checked={floatingPlayerBar}
                  onCheckedChange={(checked) =>
                    setPlayerBarPosition(checked ? 'main' : 'global')
                  }
                />
              </Row>
              <Row description="界面显示语言" label="语言">
                <span className="text-sm text-muted-foreground">简体中文</span>
              </Row>
            </div>
          </SectionCard>

          <SectionCard
            sectionRef={(el) => {
              sectionRefs.current.account = el;
            }}
            style={{ animationDelay: '80ms' }}
          >
            <SectionTitle icon={User}>账户</SectionTitle>
            <div className="divide-y divide-border/30">
              {isLoggedIn ? (
                <>
                  <Row label="用户">
                    <div className="flex items-center gap-2">
                      {avatarUrl ? (
                        <DecodedImage
                          alt={nickname}
                          className="size-full object-cover"
                          containerClassName="size-6 rounded-full"
                          src={avatarUrl}
                        />
                      ) : (
                        <User className="size-5 text-muted-foreground" />
                      )}
                      <span className="text-sm">
                        {nickname || `ID: ${userId}`}
                      </span>
                    </div>
                  </Row>
                  <Row label="用户 ID">
                    <span className="text-sm text-muted-foreground">
                      {userId}
                    </span>
                  </Row>
                  <Row label="退出登录">
                    <Button
                      onClick={() => {
                        logout();
                        toast.success('已退出登录');
                      }}
                      variant="outline"
                    >
                      <LogOut className="size-4" />
                      退出登录
                    </Button>
                  </Row>
                </>
              ) : (
                <Row label="登录网易云音乐">
                  <Button onClick={() => openLogin()}>立即登录</Button>
                </Row>
              )}
            </div>
          </SectionCard>

          <SectionCard
            sectionRef={(el) => {
              sectionRefs.current.playback = el;
            }}
            style={{ animationDelay: '160ms' }}
          >
            <SectionTitle icon={Headphones}>播放</SectionTitle>
            <div className="divide-y divide-border/30">
              <Row description="新播放队列的默认模式" label="默认播放模式">
                <span className="text-sm text-muted-foreground">顺序播放</span>
              </Row>
              <Row
                description={`${audioQualityOption?.description ?? ''} · 无权限 / 该曲无此档时会自动降级（播放栏徽标显示实际档位）`}
                label="播放音质"
              >
                <Select.Root
                  onValueChange={(v) => {
                    setAudioQuality(v as AudioQuality);
                    toast.success(`音质已切换为「${audioQualityLabel(v)}」`);
                  }}
                  value={audioQuality}
                >
                  <Select.Trigger className="w-28">
                    <Select.Value>
                      {audioQualityLabel(audioQuality)}
                    </Select.Value>
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner>
                      <Select.Popup>
                        <Select.List className="space-y-0.5">
                          {AUDIO_QUALITY_OPTIONS.map((option) => (
                            <Select.Item
                              key={option.value}
                              value={option.value}
                            >
                              <Select.ItemText>
                                {option.label}
                                <span className="ml-2 text-xs text-muted-foreground">
                                  {option.description}
                                </span>
                              </Select.ItemText>
                              <Select.ItemIndicator>
                                <Check className="size-4" />
                              </Select.ItemIndicator>
                            </Select.Item>
                          ))}
                        </Select.List>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              </Row>
              <Row
                description="把听过的歌同步到网易云「最近播放」（用官方客户端也能看到）"
                label="上报播放记录"
              >
                <Switch
                  checked={savePlaybackHistory}
                  onCheckedChange={setSavePlaybackHistory}
                />
              </Row>
            </div>
          </SectionCard>

          <SectionCard
            sectionRef={(el) => {
              sectionRefs.current.cache = el;
            }}
            style={{ animationDelay: '240ms' }}
          >
            <SectionTitle icon={Database}>缓存</SectionTitle>
            <div className="divide-y divide-border/30">
              <Row
                description="播放过的歌曲会缓存到本地，重复播放无需重新下载"
                label="音频缓存上限"
              >
                <Select.Root
                  onValueChange={(v) => setAudioCacheLimitMB(Number(v))}
                  value={String(audioCacheLimitMB)}
                >
                  <Select.Trigger className="w-28">
                    <Select.Value>
                      {audioCacheLimitMB > 0
                        ? formatBytes(audioCacheLimitMB * 1024 * 1024)
                        : '关闭'}
                    </Select.Value>
                  </Select.Trigger>
                  <Select.Portal>
                    <Select.Positioner>
                      <Select.Popup>
                        <Select.List>
                          {AUDIO_CACHE_LIMIT_OPTIONS.map((mb) => (
                            <Select.Item key={mb} value={String(mb)}>
                              <Select.ItemText>
                                {mb > 0
                                  ? formatBytes(mb * 1024 * 1024)
                                  : '关闭'}
                              </Select.ItemText>
                              <Select.ItemIndicator>
                                <Check className="size-4" />
                              </Select.ItemIndicator>
                            </Select.Item>
                          ))}
                        </Select.List>
                      </Select.Popup>
                    </Select.Positioner>
                  </Select.Portal>
                </Select.Root>
              </Row>
              <Row
                description={audioCacheDir || '音频文件缓存位置'}
                label="音频缓存占用"
              >
                <span className="text-sm text-muted-foreground">
                  {audioCache === null
                    ? '--'
                    : `${formatBytes(audioCache.totalBytes)} · ${audioCache.count} 首`}
                </span>
                <Button
                  disabled={!audioCache || audioCache.count === 0}
                  onClick={handleClearAudioCache}
                  variant="outline"
                >
                  清除
                </Button>
              </Row>
              <Row description="每日推荐等接口数据缓存" label="数据缓存">
                <span className="text-sm text-muted-foreground">
                  {cacheCount === null ? '--' : `${cacheCount} 项`}
                </span>
                <Button
                  disabled={cacheCount === 0 || cacheCount === null}
                  onClick={handleClearCache}
                  variant="outline"
                >
                  清除
                </Button>
              </Row>
            </div>
          </SectionCard>

          <SectionCard
            sectionRef={(el) => {
              sectionRefs.current.about = el;
            }}
            style={{ animationDelay: '320ms' }}
          >
            <SectionTitle icon={Info}>关于</SectionTitle>
            <div className="divide-y divide-border/30">
              <Row label="版本号">
                <span className="text-sm text-muted-foreground">
                  {appVersion}
                </span>
              </Row>
              <Row label="检查更新">
                {updateStatus === 'idle' && (
                  <Button onClick={handleCheckUpdate} variant="outline">
                    检查更新
                  </Button>
                )}
                {updateStatus === 'checking' && (
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <RefreshCw className="size-3 animate-spin" />
                    正在检查...
                  </span>
                )}
                {updateStatus === 'up-to-date' && (
                  <span className="text-sm text-muted-foreground">
                    已是最新
                  </span>
                )}
                {updateStatus === 'available' && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {update?.version}
                    </span>
                    <Button onClick={handleDownload}>立即更新</Button>
                  </div>
                )}
                {updateStatus === 'downloading' && (
                  <span className="text-sm text-muted-foreground">
                    下载中 {downloadProgress}%
                  </span>
                )}
                {updateStatus === 'installing' && (
                  <span className="text-sm text-muted-foreground">
                    正在安装...
                  </span>
                )}
                {updateStatus === 'error' && (
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-destructive">检查失败</span>
                    <Button onClick={handleCheckUpdate} variant="outline">
                      重试
                    </Button>
                  </div>
                )}
              </Row>
            </div>
          </SectionCard>
        </div>
      </ScrollArea>
    </div>
  );
}

function SectionCard({
  children,
  style,
  sectionRef,
}: {
  children: React.ReactNode;
  style?: React.CSSProperties;
  sectionRef?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div
      // 卡片自身不留内边距：标题与行各自持有 px-4，行 hover 才能铺满到卡片边缘，
      // overflow-hidden 让 hover 底色跟随卡片圆角裁切。
      className="overflow-hidden rounded-lg border border-border/40 bg-card animate-content-enter"
      data-focus-zone
      ref={sectionRef}
      style={style}
    >
      {children}
    </div>
  );
}

function SectionTitle({
  children,
  icon: Icon,
}: {
  children: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex items-center gap-2 px-4 pt-3.5 pb-2">
      {Icon && (
        <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
          <Icon className="size-3.5" />
        </span>
      )}
      <h2 className="text-sm font-semibold tracking-tight">{children}</h2>
    </div>
  );
}

const Row = ({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) => {
  return (
    <div className="flex flex-col gap-1.5 px-4 py-3 transition-colors duration-83 ease-out hover:bg-surface-hover sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <span className="text-sm leading-5">{label}</span>
        {description && (
          <p className="mt-0.5 text-xs leading-4 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
        {children}
      </div>
    </div>
  );
};
