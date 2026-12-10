import React from 'react'
import { Composition } from 'remotion'
import { AtlasFlow } from './AtlasFlow'
import { AtlasLoop } from './AtlasLoop'
import { SocialPreview } from './SocialPreview'

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="AtlasFlow"
        component={AtlasFlow}
        durationInFrames={703}
        fps={25}
        width={1920}
        height={1080}
      />
      <Composition
        id="AtlasLoopZh"
        component={AtlasLoop}
        defaultProps={{ locale: 'zh' }}
        durationInFrames={252}
        fps={25}
        width={976}
        height={626}
      />
      <Composition
        id="SocialPreview"
        component={SocialPreview}
        defaultProps={{ locale: 'en' }}
        durationInFrames={1}
        fps={30}
        width={1280}
        height={640}
      />
      <Composition
        id="SocialPreviewZh"
        component={SocialPreview}
        defaultProps={{ locale: 'zh' }}
        durationInFrames={1}
        fps={30}
        width={1280}
        height={640}
      />
      <Composition
        id="AtlasLoopEn"
        component={AtlasLoop}
        defaultProps={{ locale: 'en' }}
        durationInFrames={252}
        fps={25}
        width={976}
        height={626}
      />
    </>
  )
}
