'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import type { SeatLayoutMetaDto, ScheduleSeatDto } from '@bustix/shared-types';
import { cn, formatLKR } from '@/lib/utils';
import { SeatPassengerTooltipCard } from './seat-passenger-tooltip';

export type CabinView = 'overview' | 'top' | 'front' | 'rear' | 'left' | 'right';

export interface Cabin3DProps {
  layout: SeatLayoutMetaDto;
  seats: ScheduleSeatDto[];
  selectedIds: string[];
  onToggle: (seatId: string) => void;
  view: CabinView;
  resetSignal?: number;
  busType?: string;
  zoomCommand?: { direction: 'in' | 'out'; nonce: number } | null;
}

const WALL = '#2f1b47';
const WALL_TRIM = '#d9b46a';
const FLOOR = '#e9dfd1';
const PEDESTAL = '#3d235f';
const PEDESTAL_PREMIUM = '#a97c2f';
const CUSHION = '#66bb6a';
const CUSHION_HOVER = '#99e6a8';
const SELECTED = '#7041a6';
const SELECTED_EMISSIVE = '#542b78';
const HELD_MINE = '#f0b429';
const HELD_OTHER = '#f0b429';
const BOOKED = '#ef5350';
const BLOCKED = '#9e9e9e';
const GLASS = '#bfe3ff';


// Simple drag-vs-click guard: if the pointer moved between down and up,
// clicks on seats are ignored so camera drags do not toggle seats.
let downPos: { x: number; y: number } | null = null;
let dragMoved = false;
let lastPointerType = 'mouse';
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => {
    downPos = { x: e.clientX, y: e.clientY };
    dragMoved = false;
    lastPointerType = e.pointerType || 'mouse';
  });
  window.addEventListener('pointerup', (e) => {
    if (downPos) {
      const dx = e.clientX - downPos.x;
      const dy = e.clientY - downPos.y;
      if (Math.hypot(dx, dy) > 5) dragMoved = true;
      downPos = null;
    }
  });
}

function useSeatColors(
  seat: ScheduleSeatDto,
  selected: boolean,
  hovered: boolean,
): { cushion: string; base: string; emissive: string; emissiveIntensity: number; opacity: number; clickable: boolean } {
  const heldByMe = seat.status === 'HELD' && seat.heldByMe;
  const clickable = seat.status === 'AVAILABLE' || heldByMe;
  if (selected) {
    return { cushion: SELECTED, base: PEDESTAL, emissive: SELECTED_EMISSIVE, emissiveIntensity: 0.4, opacity: 1, clickable };
  }
  if (heldByMe) {
    return { cushion: HELD_MINE, base: PEDESTAL, emissive: SELECTED_EMISSIVE, emissiveIntensity: 0.15, opacity: 1, clickable: true };
  }
  if (seat.status === 'HELD') {
    return { cushion: HELD_OTHER, base: PEDESTAL, emissive: '#7a5410', emissiveIntensity: 0.12, opacity: 1, clickable: false };
  }
  if (seat.status === 'BOOKED') {
    return { cushion: BOOKED, base: '#4a3a30', emissive: '#000000', emissiveIntensity: 0, opacity: 0.55, clickable: false };
  }
  if (seat.status === 'BLOCKED') {
    return { cushion: BLOCKED, base: '#3a2f2a', emissive: '#000000', emissiveIntensity: 0, opacity: 0.4, clickable: false };
  }
  return {
    cushion: hovered ? CUSHION_HOVER : CUSHION,
    base: seat.category === 'PREMIUM' ? PEDESTAL_PREMIUM : PEDESTAL,
    emissive: hovered ? '#3a1d63' : '#000000',
    emissiveIntensity: hovered ? 0.12 : 0,
    opacity: 1,
    clickable: true,
  };
}

function SeatMesh({
  seat,
  selected,
  hovered,
  onHover,
  onToggle,
  onBookedTap,
}: {
  seat: ScheduleSeatDto;
  selected: boolean;
  hovered: boolean;
  onHover: (seatId: string | null) => void;
  onToggle: (seatId: string) => void;
  onBookedTap: (seatId: string | null) => void;
}) {
  const c = useSeatColors(seat, selected, hovered);
  const premium = seat.category === 'PREMIUM';
  const transparent = c.opacity < 1;

  return (
    <group
      position={[seat.x, 0, seat.z]}
      onClick={(e) => {
        e.stopPropagation();
        if (dragMoved) return;
        if (c.clickable) {
          onBookedTap(null);
          onToggle(seat.seatId);
        } else if (seat.status === 'BOOKED' && lastPointerType !== 'mouse') {
          onBookedTap(seat.seatId);
        }
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        if ((e.nativeEvent as PointerEvent).pointerType === 'mouse') onHover(seat.seatId);
      }}
      onPointerOut={(e) => {
        e.stopPropagation();
        if ((e.nativeEvent as PointerEvent).pointerType === 'mouse') onHover(null);
      }}
    >
      {/* pedestal / base */}
      <RoundedBox args={[0.42, 0.34, 0.42]} radius={0.05} smoothness={3} position={[0, 0.19, 0]}>
        <meshStandardMaterial color={c.base} roughness={0.65} metalness={premium ? 0.35 : 0.1} />
      </RoundedBox>
      {/* premium trim */}
      {premium ? (
        <mesh position={[0, 0.375, 0.02]}>
          <boxGeometry args={[0.46, 0.025, 0.46]} />
          <meshStandardMaterial color={WALL_TRIM} metalness={0.55} roughness={0.35} />
        </mesh>
      ) : null}
      {/* cushion */}
      <RoundedBox args={[0.44, 0.13, 0.46]} radius={0.055} smoothness={3} position={[0, 0.48, 0.02]} castShadow>
        <meshStandardMaterial
          color={c.cushion}
          emissive={c.emissive}
          emissiveIntensity={c.emissiveIntensity}
          roughness={0.72}
          metalness={0.02}
          transparent={transparent}
          opacity={c.opacity}
        />
      </RoundedBox>
      {/* backrest */}
      <RoundedBox args={[0.44, 0.62, 0.13]} radius={0.055} smoothness={3} position={[0, 0.82, 0.24]} rotation={[-0.1, 0, 0]} castShadow>
        <meshStandardMaterial
          color={c.cushion}
          emissive={c.emissive}
          emissiveIntensity={c.emissiveIntensity}
          roughness={0.72}
          metalness={0.02}
          transparent={transparent}
          opacity={c.opacity}
        />
      </RoundedBox>
      {/* headrest */}
      <RoundedBox args={[0.3, 0.18, 0.1]} radius={0.045} smoothness={3} position={[0, 1.19, 0.27]} rotation={[-0.1, 0, 0]}>
        <meshStandardMaterial
          color={premium ? WALL_TRIM : c.cushion}
          emissive={c.emissive}
          emissiveIntensity={c.emissiveIntensity}
          roughness={0.6}
          metalness={premium ? 0.4 : 0.05}
          transparent={transparent}
          opacity={c.opacity}
        />
      </RoundedBox>
      {/* armrests */}
      {[-0.24, 0.24].map((x) => (
        <mesh key={x} position={[x, 0.68, 0.04]}>
          <boxGeometry args={[0.045, 0.055, 0.4]} />
          <meshStandardMaterial color={c.base} roughness={0.55} metalness={0.15} transparent={transparent} opacity={c.opacity} />
        </mesh>
      ))}

      {(selected || hovered) && seat.status !== 'BOOKED' ? (
        <Html center position={[0, 1.62, 0.05]} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
          <div className="flex -translate-y-2 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/20 bg-royal-950/95 px-2.5 py-1 text-[10px] font-bold text-white shadow-lg">
            <span className="text-gold-300">{seat.seatNumber}</span>
            <span className="text-white/50">·</span>
            <span>{formatLKR(seat.price)}</span>
            {premium ? <span className="rounded-full bg-gold-400/20 px-1.5 py-0.5 text-[8px] uppercase tracking-wide text-gold-200">Premium</span> : null}
          </div>
        </Html>
      ) : null}
    </group>
  );
}

function CameraRig({
  view,
  lengthM,
  widthM,
  resetSignal,
  zoomCommand,
}: {
  view: CabinView;
  lengthM: number;
  widthM: number;
  resetSignal?: number;
  zoomCommand?: { direction: 'in' | 'out'; nonce: number } | null;
}) {
  const { camera } = useThree();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controls = useRef<any>(null);
  const animating = useRef(true);
  const zoomPos = useRef<THREE.Vector3 | null>(null);
  const maxDistance = Math.max(lengthM * 1.35, 14);

  const { position, target } = useMemo(() => {
    const halfL = lengthM / 2;
    switch (view) {
      case 'top':
        return {
          position: new THREE.Vector3(0, Math.max(lengthM * 0.92 + 2.5, 9), 0.8),
          target: new THREE.Vector3(0, 0, 0.2),
        };
      case 'front':
        return {
          position: new THREE.Vector3(0, 2.5, -halfL - 1.6),
          target: new THREE.Vector3(0, 0.5, 0),
        };
      case 'rear':
        return {
          position: new THREE.Vector3(0, 2.5, halfL + 1.6),
          target: new THREE.Vector3(0, 0.5, 0),
        };
      case 'left':
        return {
          position: new THREE.Vector3(-widthM / 2 - 7.2, 3.6, 0),
          target: new THREE.Vector3(0, 0.45, 0),
        };
      case 'right':
        return {
          position: new THREE.Vector3(widthM / 2 + 7.2, 3.6, 0),
          target: new THREE.Vector3(0, 0.45, 0),
        };
      default:
        return {
          position: new THREE.Vector3(0, 5.6, lengthM / 2 + 2.6),
          target: new THREE.Vector3(0, 0.35, 0.2),
        };
    }
  }, [view, lengthM, widthM]);

  useEffect(() => {
    animating.current = true;
    zoomPos.current = null;
  }, [view]);

  useEffect(() => {
    if (resetSignal !== undefined) {
      animating.current = true;
      zoomPos.current = null;
    }
  }, [resetSignal]);

  useEffect(() => {
    if (!zoomCommand || !controls.current) return;
    const c = controls.current;
    const offset = camera.position.clone().sub(c.target);
    const distance = offset.length();
    const factor = zoomCommand.direction === 'in' ? 0.76 : 1.3;
    const nextDistance = THREE.MathUtils.clamp(distance * factor, 2.2, maxDistance);
    zoomPos.current = c.target.clone().add(offset.normalize().multiplyScalar(nextDistance));
    animating.current = false;
  }, [zoomCommand, camera, maxDistance]);

  useEffect(() => {
    if (controls.current) {
      controls.current.target.copy(target);
      controls.current.update();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, delta) => {
    const c = controls.current;
    if (!c) return;
    if (zoomPos.current) {
      camera.position.lerp(zoomPos.current, Math.min(1, delta * 9));
      c.update();
      if (camera.position.distanceTo(zoomPos.current) < 0.05) zoomPos.current = null;
      return;
    }
    if (animating.current) {
      const step = Math.min(1, delta * 4.5);
      camera.position.lerp(position, step);
      c.target.lerp(target, step);
      c.update();
      if (camera.position.distanceTo(position) < 0.06 && c.target.distanceTo(target) < 0.04) {
        animating.current = false;
      }
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.08}
      rotateSpeed={0.75}
      zoomSpeed={0.85}
      minDistance={2}
      maxDistance={maxDistance}
      minPolarAngle={0.08}
      maxPolarAngle={Math.PI / 2.04}
      touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE }}
      onStart={() => {
        animating.current = false;
        zoomPos.current = null;
      }}
    />
  );
}

function CabinStructure({
  layout,
  onFloorClick,
}: {
  layout: SeatLayoutMetaDto;
  onFloorClick: () => void;
}) {
  const { lengthM, widthM } = layout;
  const halfW = widthM / 2;
  const halfL = lengthM / 2;
  const pillarCount = Math.max(4, Math.round(lengthM / 1.15));
  const pillarPositions = Array.from({ length: pillarCount }, (_, i) => -halfL + ((i + 0.5) / pillarCount) * lengthM);

  return (
    <group onPointerMissed={undefined}>
      {/* floor */}
      <mesh position={[0, -0.06, 0]} onClick={onFloorClick}>
        <boxGeometry args={[widthM + 0.3, 0.12, lengthM + 0.25]} />
        <meshStandardMaterial color={FLOOR} roughness={0.85} />
      </mesh>
      {/* aisle runner */}
      <mesh position={[0, 0.005, 0.15]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[Math.max(0.42, layout.aisleWidthM - 0.04), lengthM - 1.4]} />
        <meshStandardMaterial color="#cbb79c" roughness={0.9} />
      </mesh>
      {/* aisle guide dots */}
      {Array.from({ length: Math.max(0, layout.rows - 1) }).map((_, i) => {
        const seatRows = layout.rows > 1 ? layout.rows - 1 : 1;
        const frontZone = 2.2;
        const z = -halfL + frontZone + ((i + 0.5) / seatRows) * (lengthM - frontZone - 0.9);
        return (
          <mesh key={i} position={[0, 0.015, z]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.035, 12]} />
            <meshStandardMaterial color="#a68d70" />
          </mesh>
        );
      })}

      {/* side lower panels + windows */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * (halfW + 0.05), 0.48, 0]}>
            <boxGeometry args={[0.1, 0.96, lengthM]} />
            <meshStandardMaterial color={WALL} roughness={0.6} metalness={0.1} />
          </mesh>
          <mesh position={[side * (halfW + 0.01), 0.9, 0]}>
            <boxGeometry args={[0.04, 0.05, lengthM]} />
            <meshStandardMaterial color={WALL_TRIM} metalness={0.5} roughness={0.4} />
          </mesh>
          {/* window glass */}
          <mesh position={[side * (halfW + 0.05), 1.42, 0]}>
            <boxGeometry args={[0.035, 0.72, lengthM * 0.96]} />
            <meshPhysicalMaterial
              color={GLASS}
              transparent
              opacity={0.22}
              roughness={0.08}
              metalness={0}
              side={THREE.DoubleSide}
            />
          </mesh>
          {/* top rail */}
          <mesh position={[side * (halfW + 0.05), 2.02, 0]}>
            <boxGeometry args={[0.12, 0.11, lengthM]} />
            <meshStandardMaterial color="#3b2554" roughness={0.55} metalness={0.15} />
          </mesh>
          {/* window pillars */}
          {pillarPositions.map((z) => (
            <mesh key={`${side}-${z}`} position={[side * (halfW + 0.05), 1.42, z]}>
              <boxGeometry args={[0.09, 0.76, 0.1]} />
              <meshStandardMaterial color="#f0e7da" roughness={0.5} />
            </mesh>
          ))}
          {/* wheels hint outside */}
          {[-0.62, 0.45].map((f) => (
            <mesh key={f} position={[side * (halfW + 0.16), 0.18, lengthM * f * 0.5]} rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.34, 0.34, 0.16, 22]} />
              <meshStandardMaterial color="#24140f" roughness={0.9} />
            </mesh>
          ))}
        </group>
      ))}

      {/* front wall / dashboard */}
      <group position={[0, 0, -halfL + 0.06]}>
        <mesh position={[0, 0.75, 0]}>
          <boxGeometry args={[widthM + 0.2, 1.5, 0.14]} />
          <meshStandardMaterial color="#2a1741" roughness={0.5} metalness={0.12} />
        </mesh>
        <mesh position={[0, 0.34, 0.08]}>
          <boxGeometry args={[widthM - 0.25, 0.36, 0.34]} />
          <meshStandardMaterial color="#3a2354" roughness={0.6} />
        </mesh>
        {/* steering wheel */}
        <group position={[0.48, 0.94, 0.52]} rotation={[0.55, 0, 0]}>
          <mesh>
            <torusGeometry args={[0.19, 0.03, 12, 28]} />
            <meshStandardMaterial color="#1d1226" roughness={0.5} />
          </mesh>
          <mesh position={[0.48, 0.94, 0.52]}>
            <cylinderGeometry args={[0.035, 0.035, 0.5, 12]} />
            <meshStandardMaterial color="#2c1b3a" />
          </mesh>
        </group>
        {/* driver seat platform */}
        <mesh position={[0.48, 0.16, 0.82]}>
          <boxGeometry args={[0.75, 0.32, 0.9]} />
          <meshStandardMaterial color="#3b2654" roughness={0.6} />
        </mesh>
        {/* dashboard glow */}
        <mesh position={[0.48, 0.68, 0.25]}>
          <boxGeometry args={[0.4, 0.12, 0.05]} />
          <meshStandardMaterial color="#8fd0ff" emissive="#4aa8ff" emissiveIntensity={0.8} />
        </mesh>
        {/* entry step */}
        <mesh position={[-0.55, 0.2, 0.55]}>
          <boxGeometry args={[0.6, 0.08, 0.9]} />
          <meshStandardMaterial color="#d6c7b3" roughness={0.7} />
        </mesh>
        {/* windshield glass */}
        <mesh position={[0, 1.55, 0.04]}>
          <boxGeometry args={[widthM + 0.16, 0.9, 0.03]} />
          <meshPhysicalMaterial color={GLASS} transparent opacity={0.25} roughness={0.06} />
        </mesh>
      </group>

      {/* rear wall */}
      <mesh position={[0, 0.95, halfL - 0.04]}>
        <boxGeometry args={[widthM + 0.2, 1.9, 0.12]} />
        <meshStandardMaterial color="#34204d" roughness={0.6} />
      </mesh>
      <mesh position={[0, 1.42, halfL - 0.12]}>
        <boxGeometry args={[widthM - 0.3, 0.5, 0.03]} />
        <meshPhysicalMaterial color={GLASS} transparent opacity={0.22} roughness={0.06} />
      </mesh>

      {/* destination board at front top */}
      <mesh position={[0, 2.12, -halfL + 0.1]}>
        <boxGeometry args={[1.2, 0.2, 0.06]} />
        <meshStandardMaterial color="#160b22" emissive="#d9a441" emissiveIntensity={0.35} />
      </mesh>
    </group>
  );
}

function CabinScene({
  layout,
  seats,
  selectedIds,
  onToggle,
  view,
  resetSignal,
  pinnedTooltipId,
  onPinTooltip,
  hoverResetSignal,
}: Cabin3DProps & {
  pinnedTooltipId: string | null;
  onPinTooltip: (seatId: string | null) => void;
  hoverResetSignal: number;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [tooltipSeatId, setTooltipSeatId] = useState<string | null>(null);
  const [tooltipVisible, setTooltipVisible] = useState(false);
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const ordered = useMemo(() => [...seats].sort((a, b) => a.row - b.row || a.column - b.column), [seats]);
  const hoveredSeat = hovered ? ordered.find((s) => s.seatId === hovered) : undefined;
  const activeBookedId = hoveredSeat?.status === 'BOOKED' ? hoveredSeat.seatId : pinnedTooltipId;
  useEffect(() => {
    setHovered(null);
  }, [hoverResetSignal]);
  useEffect(() => {
    const clickable = !!hoveredSeat && (hoveredSeat.status === 'AVAILABLE' || (hoveredSeat.status === 'HELD' && hoveredSeat.heldByMe));
    if (typeof document !== 'undefined') {
      document.body.style.cursor = clickable ? 'pointer' : hoveredSeat?.status === 'BOOKED' ? 'help' : '';
    }
    return () => {
      if (typeof document !== 'undefined') document.body.style.cursor = '';
    };
  }, [hoveredSeat]);

  useEffect(() => {
    if (activeBookedId) {
      setTooltipSeatId(activeBookedId);
      const frame = requestAnimationFrame(() => setTooltipVisible(true));
      return () => cancelAnimationFrame(frame);
    }
    setTooltipVisible(false);
    const timer = setTimeout(() => setTooltipSeatId(null), 160);
    return () => clearTimeout(timer);
  }, [activeBookedId]);

  const tooltipSeat = tooltipSeatId
    ? ordered.find((s) => s.seatId === tooltipSeatId && s.status === 'BOOKED')
    : undefined;

  return (
    <>
      <color attach="background" args={['#1b0f2b']} />
      <fog attach="fog" args={['#1b0f2b', 16, 34]} />
      <ambientLight intensity={0.62} />
      <hemisphereLight args={['#f6e9ff', '#24140f', 0.5]} />
      <directionalLight position={[5, 10, 7]} intensity={1.35} color="#fff4e6" />
      <directionalLight position={[-6, 6, -5]} intensity={0.45} color="#b68fe0" />
      <pointLight position={[0, 1.85, -layout.lengthM * 0.22]} intensity={7} distance={7} color="#ffd9a6" decay={2} />
      <pointLight position={[0, 1.85, layout.lengthM * 0.22]} intensity={7} distance={7} color="#ffd9a6" decay={2} />

      <CabinStructure
        layout={layout}
        onFloorClick={() => {
          setHovered(null);
          onPinTooltip(null);
        }}
      />

      {ordered.map((seat) => (
        <SeatMesh
          key={seat.scheduleSeatId}
          seat={seat}
          selected={selectedSet.has(seat.seatId)}
          hovered={hovered === seat.seatId}
          onHover={setHovered}
          onToggle={onToggle}
          onBookedTap={(seatId) => onPinTooltip(seatId && pinnedTooltipId === seatId ? null : seatId)}
        />
      ))}

      {tooltipSeat ? (
        <Html
          key={tooltipSeat.seatId}
          center
          position={[tooltipSeat.x, 1.95, tooltipSeat.z]}
          zIndexRange={[60, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <div
            className={cn(
              'transition-[opacity,transform] duration-150 ease-out',
              tooltipVisible ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-1 scale-95 opacity-0',
            )}
          >
            <SeatPassengerTooltipCard
              seatNumber={tooltipSeat.seatNumber}
              passengerGender={tooltipSeat.passengerGender}
            />
          </div>
        </Html>
      ) : null}

      <CameraRig view={view} lengthM={layout.lengthM} widthM={layout.widthM} resetSignal={resetSignal} />
    </>
  );
}

export default function Cabin3D(props: Cabin3DProps) {
  const [pinnedTooltipId, setPinnedTooltipId] = useState<string | null>(null);
  const [hoverResetSignal, setHoverResetSignal] = useState(0);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const pointerInsideRef = useRef(false);

  useEffect(() => {
    if (!pinnedTooltipId) return;
    const seat = props.seats.find((s) => s.seatId === pinnedTooltipId);
    if (!seat || seat.status !== 'BOOKED') setPinnedTooltipId(null);
  }, [props.seats, pinnedTooltipId]);

  useEffect(() => {
    const onPointerActivity = (event: PointerEvent) => {
      const target = event.target as Node | null;
      const inside = !!target && !!wrapperRef.current?.contains(target);
      if (event.type === 'pointerdown' && !inside) setPinnedTooltipId(null);
      if (inside) {
        pointerInsideRef.current = true;
        return;
      }
      if (pointerInsideRef.current) {
        pointerInsideRef.current = false;
        setHoverResetSignal((n) => n + 1);
      }
    };
    document.addEventListener('pointermove', onPointerActivity, true);
    document.addEventListener('pointerdown', onPointerActivity, true);
    return () => {
      document.removeEventListener('pointermove', onPointerActivity, true);
      document.removeEventListener('pointerdown', onPointerActivity, true);
    };
  }, []);

  return (
    <div ref={wrapperRef} className="relative h-full w-full">
      <Canvas
        dpr={[1, 1.5]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
        camera={{ position: [0, 5.6, props.layout.lengthM / 2 + 2.6], fov: 42, near: 0.1, far: 80 }}
        onPointerMissed={() => setPinnedTooltipId(null)}
      >
        <CabinScene
          {...props}
          pinnedTooltipId={pinnedTooltipId}
          onPinTooltip={setPinnedTooltipId}
          hoverResetSignal={hoverResetSignal}
        />
      </Canvas>
    </div>
  );
}
