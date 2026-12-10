import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';

interface EdgePair {
  a: THREE.Vector3;
  b: THREE.Vector3;
  speed: number;
  offset: number;
  isLime: boolean;
}

interface NetworkData {
  points: THREE.Vector3[];
  lineGeometry: THREE.BufferGeometry;
  signalEdges: EdgePair[];
}

function createNetworkData(): NetworkData {
  const points: THREE.Vector3[] = [];
  const count = 132;
  const radius = 2.68;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < count; i++) {
    const y = 1 - (i / (count - 1)) * 2;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;

    points.push(
      new THREE.Vector3(
        Math.cos(theta) * ring * radius,
        y * radius,
        Math.sin(theta) * ring * radius
      )
    );
  }

  const positions: number[] = [];
  const signalEdges: EdgePair[] = [];

  for (let i = 0; i < points.length; i++) {
    const point = points[i];
    for (let j = i + 1; j < points.length; j++) {
      const other = points[j];
      const dist = point.distanceTo(other);
      if (dist < 1.13) {
        positions.push(point.x, point.y, point.z, other.x, other.y, other.z);

        // Select a curated subset of edges for calm travelling telemetry pulses
        if ((i * 7 + j * 13) % 29 === 0 && signalEdges.length < 22) {
          signalEdges.push({
            a: point,
            b: other,
            speed: 0.22 + ((i + j) % 5) * 0.05,
            offset: ((i * 19 + j * 11) % 100) / 100,
            isLime: (i + j) % 4 === 0,
          });
        }
      }
    }
  }

  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );

  return { points, lineGeometry, signalEdges };
}

function NetworkCore({ reducedMotion }: { reducedMotion: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const coreWireRef = useRef<THREE.Mesh>(null);
  const coreHaloRef = useRef<THREE.Mesh>(null);
  const pulseMeshRefs = useRef<(THREE.Mesh | null)[]>([]);

  const { points, lineGeometry, signalEdges } = useMemo(createNetworkData, []);
  const scratchVec = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    return () => {
      lineGeometry.dispose();
    };
  }, [lineGeometry]);

  useFrame((state, delta) => {
    if (reducedMotion) return;

    const elapsed = state.clock.elapsedTime;

    if (groupRef.current) {
      groupRef.current.rotation.y += Math.min(delta, 0.05) * 0.068;
      const targetX = Math.sin(elapsed * 0.14) * 0.11 + state.pointer.y * 0.06;
      const targetZ = -state.pointer.x * 0.04;
      groupRef.current.rotation.x = THREE.MathUtils.lerp(
        groupRef.current.rotation.x,
        targetX,
        0.04
      );
      groupRef.current.rotation.z = THREE.MathUtils.lerp(
        groupRef.current.rotation.z,
        targetZ,
        0.04
      );
    }

    if (coreWireRef.current) {
      const pulse = 1 + Math.sin(elapsed * 1.45) * 0.055;
      coreWireRef.current.scale.setScalar(pulse);
      coreWireRef.current.rotation.y -= Math.min(delta, 0.05) * 0.12;
    }

    if (coreHaloRef.current) {
      const haloPulse = 1 + Math.sin(elapsed * 1.45 + 0.8) * 0.08;
      coreHaloRef.current.scale.setScalar(haloPulse);
    }

    // Update travelling signal particles along edges
    for (let i = 0; i < signalEdges.length; i++) {
      const mesh = pulseMeshRefs.current[i];
      if (!mesh) continue;
      const edge = signalEdges[i];
      const t = (elapsed * edge.speed + edge.offset) % 1;
      scratchVec.lerpVectors(edge.a, edge.b, t);
      mesh.position.copy(scratchVec);
    }
  });

  return (
    <group ref={groupRef}>
      {/* Connected cyan geodesic lattice */}
      <lineSegments geometry={lineGeometry}>
        <lineBasicMaterial
          color="#1FDDF0"
          transparent
          opacity={0.56}
          toneMapped={false}
        />
      </lineSegments>

      {/* Network nodes with restrained Signal Lime priority highlights */}
      {points.map((point, index) => {
        const highlighted = index % 10 === 0;
        return (
          <group key={index} position={point}>
            <mesh>
              <sphereGeometry args={[highlighted ? 0.056 : 0.024, 14, 14]} />
              <meshBasicMaterial
                color={highlighted ? '#C6FA72' : '#5CEEFF'}
                toneMapped={false}
              />
            </mesh>
            {highlighted && (
              <mesh scale={2.8}>
                <sphereGeometry args={[0.056, 14, 14]} />
                <meshBasicMaterial
                  color="#B7F45A"
                  transparent
                  opacity={0.17}
                  depthWrite={false}
                  toneMapped={false}
                />
              </mesh>
            )}
          </group>
        );
      })}

      {/* Subtle travelling telemetry pulses along lattice connections */}
      {!reducedMotion &&
        signalEdges.map((edge, idx) => (
          <mesh
            key={`pulse-${idx}`}
            ref={(el) => {
              pulseMeshRefs.current[idx] = el;
            }}
            position={edge.a}
          >
            <sphereGeometry args={[0.028, 8, 8]} />
            <meshBasicMaterial
              color={edge.isLime ? '#B7F45A' : '#8CF5FF'}
              toneMapped={false}
            />
          </mesh>
        ))}

      {/* Central holographic wireframe intelligence core */}
      <mesh ref={coreWireRef}>
        <sphereGeometry args={[0.50, 32, 32]} />
        <meshBasicMaterial
          color="#2AE3F5"
          wireframe
          transparent
          opacity={0.62}
          toneMapped={false}
        />
      </mesh>

      {/* Soft translucent cyan aura around the core */}
      <mesh ref={coreHaloRef}>
        <sphereGeometry args={[0.42, 28, 28]} />
        <meshBasicMaterial
          color="#13D9E8"
          transparent
          opacity={0.22}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Luminous inner Signal Lime + white-cyan core beacon */}
      <mesh>
        <sphereGeometry args={[0.20, 28, 28]} />
        <meshBasicMaterial color="#D4FF8A" toneMapped={false} />
      </mesh>

      <pointLight color="#13D9E8" intensity={7.5} distance={5.5} />
      <pointLight color="#B7F45A" intensity={3.8} distance={3.5} />
    </group>
  );
}

function AmbientParticles({ reducedMotion }: { reducedMotion: boolean }) {
  const pointsRef = useRef<THREE.Points>(null);
  const count = 420;

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    // Deterministic pseudo-random distribution for consistent framing
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };

    for (let i = 0; i < count; i++) {
      arr[i * 3] = (rand() - 0.5) * 11.5;
      arr[i * 3 + 1] = (rand() - 0.5) * 8.2;
      arr[i * 3 + 2] = (rand() - 0.5) * 5.2;
    }
    return arr;
  }, []);

  useFrame((state) => {
    if (reducedMotion || !pointsRef.current) return;
    pointsRef.current.rotation.y = state.clock.elapsedTime * 0.011;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#7CEBFF"
        size={0.019}
        transparent
        opacity={0.72}
        sizeAttenuation
        toneMapped={false}
      />
    </points>
  );
}

function FallbackGlobeSVG() {
  return (
    <div
      className="w-full h-full flex items-center justify-center opacity-90"
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 420 420"
        className="w-[82%] max-w-[460px] h-auto"
        fill="none"
      >
        <defs>
          <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#D4FF8A" stopOpacity="0.95" />
            <stop offset="35%" stopColor="#13D9E8" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#13D9E8" stopOpacity="0" />
          </radialGradient>
        </defs>
        <circle cx="210" cy="210" r="168" stroke="#13D9E8" strokeOpacity="0.32" />
        <ellipse cx="210" cy="210" rx="168" ry="62" stroke="#13D9E8" strokeOpacity="0.28" />
        <ellipse cx="210" cy="210" rx="168" ry="118" stroke="#13D9E8" strokeOpacity="0.24" />
        <ellipse cx="210" cy="210" rx="64" ry="168" stroke="#13D9E8" strokeOpacity="0.28" />
        <ellipse cx="210" cy="210" rx="122" ry="168" stroke="#13D9E8" strokeOpacity="0.22" />
        <circle cx="210" cy="210" r="76" fill="url(#coreGlow)" />
        <circle cx="210" cy="210" r="34" stroke="#13D9E8" strokeOpacity="0.7" strokeDasharray="4 4" />
        <circle cx="210" cy="210" r="14" fill="#B7F45A" />
        {[
          [94, 128],
          [322, 118],
          [348, 250],
          [110, 304],
          [248, 72],
          [184, 344],
        ].map(([cx, cy], idx) => (
          <g key={idx}>
            <circle cx={cx} cy={cy} r="12" fill="#B7F45A" fillOpacity="0.18" />
            <circle cx={cx} cy={cy} r="4.5" fill="#B7F45A" />
          </g>
        ))}
      </svg>
    </div>
  );
}

class CanvasErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <FallbackGlobeSVG />;
    }
    return this.props.children;
  }
}

export function NetworkGlobe() {
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(media.matches);
    const onChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return (
    <div
      className="relative w-full h-full select-none"
      aria-label="Conceptual animated security intelligence network globe"
      role="img"
    >
      <CanvasErrorBoundary>
        <Canvas
          camera={{ position: [0, 0, 7.6], fov: 42 }}
          dpr={[1, 1.5]}
          gl={{ alpha: true, antialias: true, powerPreference: 'high-performance' }}
        >
          <ambientLight intensity={0.8} />
          <NetworkCore reducedMotion={reducedMotion} />
          <AmbientParticles reducedMotion={reducedMotion} />
          <EffectComposer>
            <Bloom
              intensity={1.35}
              luminanceThreshold={0.2}
              luminanceSmoothing={0.28}
              mipmapBlur
            />
          </EffectComposer>
        </Canvas>
      </CanvasErrorBoundary>
    </div>
  );
}
