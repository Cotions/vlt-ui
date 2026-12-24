import CustomEffectFrame from "./CustomEffectFrame.jsx";
import { packParts } from "../lib/packInstall.js";
import { useElementWidth } from "../lib/useElementWidth.js";

// The scene every bank thumbnail shows, at its own size and scaled to the card:
// the background, with a creator card carrying the profile effect over it.
const W = 640;
const H = 280;
// How far in a still is taken, in ms: most effects have filled the scene by then.
const STILL_AT = 3000;
const CARD = { x: 36, y: 124, w: 568, h: 132 };

function CreatorCard({ effect, themeVars, tint, still, onStill, w, h, full }) {
  return (
    <div className={`pack-scene-card${full ? " is-full" : ""}`} style={full ? undefined : { left: CARD.x, top: CARD.y, width: w, height: h }}>
      <div className="pfx">
        <CustomEffectFrame
          effect={effect}
          seed="Nova Atelier"
          w={w}
          h={h}
          avoid={{ x1: 0, x2: 230, y1: 0, y2: 104 }}
          themeVars={themeVars}
          tint={tint}
          still={still}
          onStill={onStill}
        />
      </div>
      <div className="pack-scene-id"><span className="pack-scene-pic" /><span className="pack-scene-name" /></div>
    </div>
  );
}

// `tint` repaints the profile effect in one colour, as a creator's own colour does.
// `still` shows a picture instead of playing; onStill() follows once it is drawn.
export default function PackCardPreview({ pack, themeVars, tint = null, still = false, onStill }) {
  const [ref, width] = useElementWidth();
  const { background, profileEffect } = packParts(pack);
  const at = still ? STILL_AT : 0;
  return (
    <div ref={ref} className={`pack-scene-box${still ? "" : " is-live"}`}>
      {width > 0 && (
        <div className="pack-scene" style={{ width: W, height: H, transform: `scale(${width / W})`, ...themeVars }}>
          {background && (
            <div className="pfx">
              <CustomEffectFrame effect={background} seed="app-bg" w={W} h={H} avoid={null} themeVars={themeVars} still={at} onStill={onStill} />
            </div>
          )}
          {profileEffect && (background
            ? <CreatorCard effect={profileEffect} themeVars={themeVars} tint={tint} still={at} onStill={onStill} w={CARD.w} h={CARD.h} />
            : <CreatorCard effect={profileEffect} themeVars={themeVars} tint={tint} still={at} onStill={onStill} w={W} h={H} full />)}
        </div>
      )}
    </div>
  );
}
