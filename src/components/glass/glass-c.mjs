// C 基准。输入为未叠加控件的、不透明背景的 RGBA 字节，来自 getImageData(...).data。
export function measureGlass(pixels) {
  if (!pixels?.length || pixels.length % 4) throw new TypeError('需要非空 RGBA 数据')
  let sum = 0, squares = 0, count = 0
  for (let i = 0; i < pixels.length; i += 16) {
    const y = (pixels[i] * .2126 + pixels[i+1] * .7152 + pixels[i+2] * .0722) / 255
    sum += y
    squares += y * y
    count++
  }
  const mean = sum / count
  const sigma = Math.sqrt(Math.max(0, squares / count - mean * mean))
  const x = Math.min(1, sigma * 5)
  const dark = mean < .5
  return {
    mean, sigma, x,
    theme: dark ? 'dark' : 'light',
    blur: 2 + Math.round(x * 1.5),
    tint: `rgba(${dark ? '0,0,0' : '255,255,255'},${.17 + x * .26})`,
    fg: dark ? '#fcfcfd' : '#1c2024',
    shadow: `0 5px 18px -4px rgba(0,0,0,${.13 + x * .22}),0 1px 3px #0002`
  }
}

// mountGlass 由现有 liquid-glass 提供。host 专用于材质，内容由调用方维护。
export function mountGlassC(mountGlass, host, pixels, nativeRefraction = true) {
  const initial = measureGlass(pixels)
  const api = mountGlass(host, {
    preset: 'button', radius: 26, edgeWidth: 11, displacement: 6,
    rimWidth: .85, reflection: .8, lightAngle: 225, dispersion: 0,
    motion: {mode: 'static'}, refraction: true, nativeRefraction,
    theme: initial.theme, blur: initial.blur
  })
  function draw(state) {
    host.style.setProperty('--lg-tint', state.tint)
    host.style.setProperty('--lg-fg', state.fg)
    host.style.boxShadow = state.shadow
    return state
  }
  draw(initial)
  return {
    update(nextPixels, enabled = api.getConfig().nativeRefraction) {
      const next = measureGlass(nextPixels)
      const prev = api.getConfig()
      if (next.theme !== prev.theme || next.blur !== prev.blur || enabled !== prev.nativeRefraction) {
        api.update({theme: next.theme, blur: next.blur, nativeRefraction: enabled})
      }
      return draw(next)
    },
    destroy: () => api.destroy()
  }
}
