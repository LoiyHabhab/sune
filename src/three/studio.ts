import * as THREE from 'three'

/**
 * The camera and lights never move; "orbiting" turns the cube in front of them, like turning it in your hands.
 * So whichever faces you look at are lit the same way, and no colour ever ends up in the dark.
 */
export function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene()
  const disposables: { dispose(): void }[] = []
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    disposables.push(geo, mat)
    const m = new THREE.Mesh(geo, mat)
    scene.add(m)
    return m
  }
  // Room: bright behind the camera, darker beyond the cube. What a face shows at a glancing angle is the far side of
  // the room, and keeping that dark is what keeps the top face saturated instead of milky.
  add(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; void main(){
      vec3 n = normalize(d);
      float front = smoothstep(-.7, .8, n.z);
      vec3 c = mix(vec3(.22, .22, .24), vec3(1.18, 1.18, 1.17), front);
      c += .75 * smoothstep(-.8, -.97, n.z); // straight behind: what silhouettes mirror, so they do not go grey
      gl_FragColor = vec4(c * mix(.75, 1.08, smoothstep(-1., 1., n.y)), 1.); }`,
  }))
  // Softboxes with feathered edges, so their reflections have no hard outline.
  const box = (pos: [number, number, number], w: number, h: number, power: number, feather = 0.35) => {
    const m = add(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: false,
      uniforms: { power: { value: power }, feather: { value: feather } },
      vertexShader: 'varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 p; uniform float power, feather; void main(){
        vec2 e = smoothstep(vec2(1.), vec2(1. - feather), abs(p));
        gl_FragColor = vec4(vec3(power), e.x * e.y); }`,
    }))
    m.position.set(...pos)
    m.lookAt(0, 0, 0)
  }
  box([0, 11, 5], 12, 6, 3.4) // overhead, forward of the cube
  box([-10, 4, 7], 5, 11, 3.2) // key side
  box([11, 2, 5], 3, 13, 3.4) // strip on the right for a crisp edge line
  box([0, -9, 6], 14, 7, 2.4) // low fill for the underside
  // Three broad panels placed where the top, left and right faces look in the resting view, each covering only part of
  // the face and feathered all the way in. They are the satin sheen that slides as the cube turns.
  box([-5, 9, -6.5], 9, 6, 3.4, 1)
  box([-9.5, -4, 1.5], 9, 6, 3.0, 1)
  box([9.5, 0, -6], 8, 7, 2.1, 1)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const target = pmrem.fromScene(scene, 0.025)
  pmrem.dispose()
  disposables.forEach((d) => d.dispose())
  return target
}

export function keyLight(shadows: boolean): THREE.DirectionalLight {
  const light = new THREE.DirectionalLight(0xffffff, 0.95)
  light.position.set(-2.6, 6, 8)
  if (shadows) {
    light.castShadow = true
    light.shadow.mapSize.set(1024, 1024)
    light.shadow.radius = 5
    light.shadow.normalBias = 0.03
    light.shadow.bias = -0.0008
    Object.assign(light.shadow.camera, { left: -2.8, right: 2.8, top: 2.8, bottom: -2.8, near: 4, far: 17 })
  }
  return light
}

/** Contact shadow: a box blurred analytically in the shader. One quad, no texture, no banding. */
export function groundShadow(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { strength: { value: 0.34 }, spread: { value: 1 } },
    vertexShader: `varying vec2 p; varying vec4 c;
      void main(){ p = position.xy; c = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = c; }`,
    fragmentShader: `varying vec2 p; varying vec4 c; uniform float strength, spread;
      vec2 erf2(vec2 x){ vec2 s = sign(x), a = abs(x); x = 1. + (.278393 + (.230389 + .078108 * (a * a)) * a) * a; x *= x; return s - s / (x * x); }
      float blurred(float h, float sigma){ vec2 k = vec2(.7071) / sigma; vec2 a = erf2((p + h) * k), b = erf2((p - h) * k); vec2 v = .5 * (a - b); return v.x * v.y; }
      float hash(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        float a = .62 * blurred(1.2, .34 * spread) + .38 * blurred(1.45, .8 * spread);
        vec2 e = smoothstep(vec2(1.), vec2(.72), abs(c.xy / c.w));
        gl_FragColor = vec4(0., 0., 0., a * strength * e.x * e.y + (hash(gl_FragCoord.xy) - .5) / 255.); }`,
  })
  const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), mat)
  m.rotation.x = -Math.PI / 2
  m.position.y = -2.15
  m.renderOrder = -1
  return m
}
