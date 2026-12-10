import React from 'react'
import { AbsoluteFill, Img, staticFile } from 'remotion'
import { ACCENT, FONT, INK, MONO, MUTED, RULE } from './Stage'

const COPY = {
  en: {
    lead: <>A category layer for the <span style={{ fontFamily: MONO, color: INK }}>/</span> menu of DeepSeek Harness.</>,
    claim: <>Find skills by category,<br />not by name.</>,
    shot: 'docs/images/menu-categories.en.png',
  },
  zh: {
    lead: <>给 DeepSeek Harness 的 <span style={{ fontFamily: MONO, color: INK }}>/</span> 菜单加一层技能类别。</>,
    claim: <>按类别找技能，<br />不用记名字。</>,
    shot: 'docs/images/menu-categories.zh.png',
  },
} as const

/**
 * The repository's social preview: the card that shows when the repo link is
 * shared on X, Discord or a chat app. GitHub takes one per repository, so the
 * English one is uploaded there; the Chinese README shows the Chinese one at
 * its top, where a reader sees it first.
 */
export const SocialPreview: React.FC<{ locale?: 'zh' | 'en' }> = ({ locale = 'en' }) => {
  const copy = COPY[locale]
  return (
    <AbsoluteFill style={{ backgroundColor: '#f4f5f7', fontFamily: FONT, color: INK }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          display: 'flex',
          alignItems: 'center',
          padding: '0 72px',
          gap: 56,
        }}
      >
        {/* Copy */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18, width: 560, flex: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <Img src={staticFile('icon.svg')} style={{ width: 64, height: 64 }} />
            <div style={{ fontSize: 64, fontWeight: 650, letterSpacing: '-0.02em' }}>Skill Atlas</div>
          </div>
          <div style={{ fontSize: locale === 'zh' ? 27 : 30, lineHeight: 1.35, color: MUTED, whiteSpace: 'nowrap' }}>{copy.lead}</div>
          <div style={{ fontSize: 34, fontWeight: 600, lineHeight: 1.3, marginTop: 6 }}>{copy.claim}</div>
          <div
            style={{
              marginTop: 10,
              padding: '16px 22px',
              borderRadius: 10,
              background: '#ffffff',
              border: `1px solid ${RULE}`,
              fontFamily: MONO,
              fontSize: 22,
              alignSelf: 'flex-start',
              boxShadow: '0 8px 24px rgba(20, 28, 45, 0.06)',
            }}
          >
            <span style={{ color: ACCENT }}>dsh</span> plugin add dsh-skill-atlas
          </div>
        </div>

        {/* The menu. The screenshot is 1800 wide and the card is ~520, so the
            image is shown larger than the card and the card shows its top-left
            part: the category list, at a size that reads on a share card. */}
        <div
          style={{
            flex: 1,
            height: 486,
            borderRadius: 18,
            overflow: 'hidden',
            border: `1px solid ${RULE}`,
            boxShadow: '0 24px 60px rgba(20, 28, 45, 0.16)',
            background: '#ffffff',
            position: 'relative',
          }}
        >
          <Img
            src={staticFile(copy.shot)}
            style={{ width: 1040, display: 'block', position: 'absolute', left: -8, top: -6, clipPath: 'inset(0 0 44px 0)' }}
          />
        </div>
      </div>
    </AbsoluteFill>
  )
}
