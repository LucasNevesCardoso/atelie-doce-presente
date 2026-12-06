// Renderizador WebGL das caixas (Three.js, carregado sob demanda).
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, PlaneGeometry, BoxGeometry, MeshPhysicalMaterial, MeshBasicMaterial,
  CanvasTexture, SRGBColorSpace, AmbientLight, DirectionalLight, PMREMGenerator, Raycaster, Vector2, NoToneMapping, Color, Object3D,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BH } from './arte';
import type { Render, ArteGL } from './hero';
import { ehFone, type Colocada } from './arco';

const PROF = 0.4; // profundidade da caixa (largura = 1)
const D2R = Math.PI / 180;

export function criarGL(canvas: HTMLCanvasElement, artes: ArteGL[], pool: number, aoPerder: () => void): Render {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  renderer.setClearColor(0x000000, 0);
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); aoPerder(); }, { once: true });

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.add(new AmbientLight(0xffffff, 0.42));
  const key = new DirectionalLight(0xffffff, 0.72); key.position.set(-0.6, 0.9, 1.4); scene.add(key);
  const camera = new PerspectiveCamera(30, 1, 10, 8000);

  const tex = (c: HTMLCanvasElement) => {
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t;
  };
  const tFrente = artes.map((a) => tex(a.frente));
  const tVerso = artes.map((a) => tex(a.verso));

  // sombra de contato (elipse suave)
  const sc = document.createElement('canvas'); sc.width = 128; sc.height = 256;
  const sg = sc.getContext('2d')!; sg.setTransform(1, 0, 0, 2, 0, 0);
  const rg = sg.createRadialGradient(64, 88, 4, 64, 88, 40);
  rg.addColorStop(0, 'rgba(30,18,10,.55)'); rg.addColorStop(1, 'rgba(30,18,10,0)');
  sg.fillStyle = rg; sg.fillRect(0, 0, 128, 128);
  const tSombra = new CanvasTexture(sc);

  const gPlano = new PlaneGeometry(1, BH);
  const gParede = new BoxGeometry(0.985, BH * 0.99, PROF);
  const gSombra = new PlaneGeometry(1.25, 1.04 * BH);
  const oculto = new MeshBasicMaterial({ visible: false });

  interface Caixa {
    g: Group; mf: Mesh; mv: Mesh; mp: Mesh; fr: MeshPhysicalMaterial; fb: MeshBasicMaterial; vb: MeshBasicMaterial; ve: MeshPhysicalMaterial; pa: MeshPhysicalMaterial;
    sombra: Mesh; sm: MeshBasicMaterial; prod: number; j: number;
  }
  const caixas: Caixa[] = [];
  const alvos: Object3D[] = [];
  for (let i = 0; i < pool; i++) {
    const mat = () => new MeshPhysicalMaterial({ transparent: true, alphaTest: 0.5, roughness: 0.72, metalness: 0, specularIntensity: 0.25, clearcoat: 0.12, clearcoatRoughness: 0.45, envMapIntensity: 0.12 });
    const fr = mat(), ve = mat();
    // foto da marca: sem luz da cena, para manter as cores da embalagem
    const fb = new MeshBasicMaterial({ transparent: true, alphaTest: 0.04 });
    const vb = new MeshBasicMaterial({ transparent: true, alphaTest: 0.04 }); // ficha legível, sem luz
    const pa = new MeshPhysicalMaterial({ roughness: 0.7, metalness: 0, envMapIntensity: 0.3, transparent: true });
    const g = new Group(); g.rotation.order = 'ZYX';
    const mf = new Mesh(gPlano, fr); mf.position.z = PROF / 2;
    const mv = new Mesh(gPlano, ve); mv.position.z = -PROF / 2; mv.rotation.y = Math.PI;
    const mp = new Mesh(gParede, [pa, pa, pa, pa, oculto, oculto]);
    g.add(mf, mv, mp);
    const sm = new MeshBasicMaterial({ map: tSombra, transparent: true, depthWrite: false });
    const sombra = new Mesh(gSombra, sm); sombra.renderOrder = -1;
    scene.add(sombra, g);
    const c: Caixa = { g, mf, mv, mp, fr, fb, vb, ve, pa, sombra, sm, prod: -1, j: 0 };
    for (const m of [mf, mv, mp]) { m.userData.caixa = c; alvos.push(m); }
    caixas.push(c);
  }

  let vw = 0, vh = 0;
  function resize() {
    vw = innerWidth; vh = innerHeight;
    const fone = ehFone(vw);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, fone ? 1.5 : 2));
    renderer.setSize(vw, vh, false);
    canvas.style.height = vh + 'px';
    const D = Math.min(2200, Math.max(1000, 1500 * Math.min(vw / 1440, vh / 900)));
    camera.position.set(0, 0, D);
    camera.fov = (2 * Math.atan(vh / 2 / D)) / D2R;
    camera.aspect = vw / vh; camera.near = 10; camera.far = 4 * D;
    camera.updateProjectionMatrix();
  }
  resize();

  function trocarProduto(c: Caixa, prod: number) {
    const a = artes[prod];
    c.prod = prod;
    if (a.foto) {
      c.mf.material = c.fb; c.fb.map = tFrente[prod]; c.fb.needsUpdate = true;
      c.mf.scale.set(a.pw, a.ph / BH, 1);
      // ficha em tamanho cheio: fica atrás da foto (face traseira não aparece de frente)
      c.mv.scale.set(1, 1, 1);
      c.mf.position.z = 0.012; c.mv.position.z = -0.012;
      c.mp.visible = false;
      c.mv.material = c.vb; c.vb.map = tVerso[prod]; c.vb.needsUpdate = true;
    } else {
      c.mf.material = c.fr; c.fr.map = tFrente[prod]; c.fr.needsUpdate = true;
      c.mf.scale.set(1, 1, 1); c.mv.scale.set(1, 1, 1);
      c.mf.position.z = PROF / 2; c.mv.position.z = -PROF / 2;
      c.mp.visible = true;
      c.mv.material = c.ve;
      c.pa.color = new Color(a.cor).lerp(new Color('#1e1a20'), 0.14);
    }
    c.ve.map = tVerso[prod]; c.ve.needsUpdate = true;
  }

  const ray = new Raycaster(), nd = new Vector2();

  return {
    tipo: 'gl',
    resize,
    desenhar(lista: Colocada[]) {
      caixas.forEach((c, i) => {
        const it = lista[i];
        if (!it || it.e.op <= 0.01) { c.g.visible = false; c.sombra.visible = false; return; }
        const { e } = it;
        if (c.prod !== it.prod) trocarProduto(c, it.prod);
        const a = artes[it.prod];
        c.j = it.j;
        c.g.visible = true;
        const s = e.h / BH;
        c.g.position.set(e.x - vw / 2, vh / 2 - e.y, e.z);
        c.g.scale.set(s * (e.sx ?? 1), s * (e.sy ?? 1), s);
        c.g.rotation.set((e.rx ?? 0) * D2R, e.ry * D2R, -e.rz * D2R);
        c.fr.opacity = c.fb.opacity = c.vb.opacity = c.ve.opacity = c.pa.opacity = e.op;
        c.sombra.visible = true;
        const fh = a.ph / BH; // altura visível / altura da caixa
        c.sombra.position.set(e.x - vw / 2, vh / 2 - (e.y + 0.32 * e.h * fh), e.z - 0.32 * e.h);
        c.sombra.rotation.z = -e.rz * D2R;
        c.sombra.scale.set(s * a.pw * Math.max(0.3, Math.abs(Math.cos(e.ry * D2R))), s * Math.max(0.5, fh), 1);
        c.sm.opacity = 0.5 * e.op;
      });
      renderer.render(scene, camera);
    },
    hit(x: number, y: number) {
      nd.set((x / vw) * 2 - 1, -(y / vh) * 2 + 1);
      ray.setFromCamera(nd, camera);
      const r = ray.intersectObjects(alvos.filter((m) => (m.userData.caixa as Caixa).g.visible && m.visible), false);
      return r.length ? (r[0].object.userData.caixa as Caixa).j : null;
    },
    mostrar(v: boolean) { canvas.classList.toggle('off', !v); },
  };
}
