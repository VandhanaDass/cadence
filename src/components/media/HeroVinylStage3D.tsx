import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Sparkles } from '@react-three/drei';
import * as THREE from 'three';

interface VinylSceneProps {
  isPlaying: boolean;
  accentColor?: string;
}

function VinylRecordMesh({ isPlaying, accentColor = '#F59E0B' }: VinylSceneProps) {
  const discGroupRef = useRef<THREE.Group>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);
  const spinSpeedRef = useRef(0.15);

  const grooveRadii = useMemo(() => [0.72, 0.92, 1.12, 1.32, 1.5], []);

  useFrame((state, delta) => {
    const targetSpeed = isPlaying ? 1.35 : 0.12;
    spinSpeedRef.current = THREE.MathUtils.lerp(spinSpeedRef.current, targetSpeed, Math.min(1, delta * 3.5));

    const pointerX = state.pointer.x * 0.18;
    const pointerY = state.pointer.y * 0.14;

    if (discGroupRef.current) {
      discGroupRef.current.rotation.z -= delta * spinSpeedRef.current;
      discGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        discGroupRef.current.rotation.x,
        -0.42 + pointerY + Math.sin(state.clock.elapsedTime * 0.6) * 0.05,
        Math.min(1, delta * 4)
      );
      discGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        discGroupRef.current.rotation.y,
        0.24 + pointerX + Math.cos(state.clock.elapsedTime * 0.45) * 0.08,
        Math.min(1, delta * 4)
      );
    }

    if (pulseRingRef.current) {
      const mat = pulseRingRef.current.material as THREE.MeshBasicMaterial;
      const baseOpacity = isPlaying ? 0.42 + Math.sin(state.clock.elapsedTime * 3.2) * 0.16 : 0.18;
      mat.opacity = THREE.MathUtils.lerp(mat.opacity, baseOpacity, Math.min(1, delta * 5));
      const scale = isPlaying ? 1.0 + Math.sin(state.clock.elapsedTime * 3.2) * 0.025 : 1.0;
      pulseRingRef.current.scale.setScalar(scale);
    }
  });

  return (
    <Float speed={isPlaying ? 1.8 : 0.9} rotationIntensity={0.18} floatIntensity={0.35}>
      <group ref={discGroupRef} rotation={[-0.42, 0.24, 0]}>
        {/* Main dark vinyl body */}
        <mesh>
          <cylinderGeometry args={[1.65, 1.65, 0.06, 64]} />
          <meshStandardMaterial color="#0F0F23" metalness={0.65} roughness={0.32} />
        </mesh>

        {/* Subtle indigo outer rim */}
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.65, 0.028, 16, 64]} />
          <meshStandardMaterial
            color="#4338CA"
            emissive="#4338CA"
            emissiveIntensity={isPlaying ? 0.85 : 0.4}
            roughness={0.25}
          />
        </mesh>

        {/* Audio-inspired outer pulse ring */}
        <mesh ref={pulseRingRef} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.92, 0.014, 12, 64]} />
          <meshBasicMaterial color={accentColor} transparent opacity={0.22} />
        </mesh>

        {/* Vinyl grooves */}
        {grooveRadii.map((radius) => (
          <mesh key={radius} position={[0, 0.032, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[radius, radius + 0.012, 64]} />
            <meshBasicMaterial color="#4338CA" transparent opacity={0.28} side={THREE.DoubleSide} />
          </mesh>
        ))}

        {/* Warm amber center label */}
        <mesh position={[0, 0.033, 0]}>
          <cylinderGeometry args={[0.52, 0.52, 0.01, 48]} />
          <meshStandardMaterial
            color={accentColor}
            emissive={accentColor}
            emissiveIntensity={isPlaying ? 0.35 : 0.15}
            roughness={0.4}
            metalness={0.2}
          />
        </mesh>

        {/* Inner dark spindle ring */}
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[0.09, 0.09, 0.02, 24]} />
          <meshStandardMaterial color="#0F0F23" metalness={0.8} roughness={0.2} />
        </mesh>
      </group>
    </Float>
  );
}

export default function HeroVinylStage3D({ isPlaying, accentColor = '#F59E0B' }: VinylSceneProps) {
  return (
    <Canvas
      dpr={[1, 1.5]}
      camera={{ position: [0, 0.25, 4.9], fov: 40 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      className="h-full w-full"
    >
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, 5, 4]} intensity={1.6} color="#F8FAFC" />
      <pointLight position={[-3, -2, 3]} intensity={2.4} color="#4338CA" />
      <pointLight position={[2.5, 1.5, 2.5]} intensity={isPlaying ? 2.6 : 1.4} color={accentColor} />

      <VinylRecordMesh isPlaying={isPlaying} accentColor={accentColor} />

      <Sparkles
        count={28}
        scale={[4.5, 3.2, 2.5]}
        size={isPlaying ? 2.2 : 1.4}
        speed={isPlaying ? 0.65 : 0.2}
        opacity={isPlaying ? 0.7 : 0.35}
        color={accentColor}
      />
    </Canvas>
  );
}
