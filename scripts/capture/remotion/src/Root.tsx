import React from 'react'
import { Composition } from 'remotion'
import { AtlasFlow } from './AtlasFlow'
import { AtlasLoop } from './AtlasLoop'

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
        durationInFrames={251}
        fps={25}
        width={976}
        height={626}
      />
      <Composition
        id="AtlasLoopEn"
        component={AtlasLoop}
        defaultProps={{ locale: 'en' }}
        durationInFrames={251}
        fps={25}
        width={976}
        height={626}
      />
    </>
  )
}
