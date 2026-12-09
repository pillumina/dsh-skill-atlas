import React from 'react'
import { AbsoluteFill, OffthreadVideo, Sequence, staticFile } from 'remotion'
import { BG, FONT, INK, MONO, MUTED, RULE } from './Stage'

const INSTALL = 'dsh plugin --profile desktop add github:pillumina/dsh-skill-atlas'
const VIDEO = staticFile('scripts/capture/remotion/out/flow-film.mp4')
/** 25 fps, matching the recording. */
const FPS = 25
const FLOW_FRAMES = 526
const INTRO = 75
const OUTRO = 100

const Card: React.FC<{
  kicker: string
  title: string
  detail?: string
  command?: string
  durationInFrames: number
}> = ({ kicker, title, detail, command, durationInFrames }) => {
  return (
    <AbsoluteFill
      style={{
        backgroundColor: BG,
        padding: '96px 120px',
        fontFamily: FONT,
        color: INK,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      }}
    >
      <div style={{ maxWidth: 1080, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ fontSize: 22, letterSpacing: '0.09em', color: MUTED, fontFamily: MONO }}>{kicker}</div>
        <div style={{ fontSize: 68, fontWeight: 650, letterSpacing: '-0.02em' }}>{title}</div>
        {detail ? (
          <div style={{ fontSize: 27, color: MUTED, lineHeight: 1.5, maxWidth: 820 }}>{detail}</div>
        ) : null}
        {command ? (
          <div
            style={{
              marginTop: 18,
              padding: '16px 24px',
              borderRadius: 8,
              background: '#ffffff',
              border: `1px solid ${RULE}`,
              fontSize: 23,
              fontFamily: MONO,
              alignSelf: 'flex-start',
            }}
          >
            {command}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  )
}

/**
 * The film is a recording of the real interface, not a slideshow of
 * screenshots: the cursor, the typing and the selection are the point.
 */
export const AtlasFlow: React.FC = () => {
  return (
    <AbsoluteFill style={{ backgroundColor: BG }}>
      <Sequence from={0} durationInFrames={INTRO}>
        <Card
          durationInFrames={INTRO}
          kicker="DSH 插件"
          title="Skill Atlas"
          detail="在 `/` 菜单中按类别查找技能，并提供维护面板与设置项。"
          command={INSTALL}
        />
      </Sequence>

      <Sequence from={INTRO} durationInFrames={FLOW_FRAMES}>
        <AbsoluteFill>
          <OffthreadVideo src={VIDEO} style={{ width: '100%', height: '100%' }} />
        </AbsoluteFill>
      </Sequence>

      <Sequence from={INTRO + FLOW_FRAMES} durationInFrames={OUTRO}>
        <Card
          durationInFrames={OUTRO}
          kicker="功能"
          title="Skill Atlas"
          detail="技能类别层 · 常用与收藏 · 语义兜底 · 维护面板 · find_skill 工具"
          command={INSTALL}
        />
      </Sequence>
    </AbsoluteFill>
  )
}
