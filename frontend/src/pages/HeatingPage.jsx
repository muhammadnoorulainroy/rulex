import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import Card, { CardHeader, CardBody } from '@/shared/components/ui/Card';
import Badge from '@/shared/components/ui/Badge';
import Button from '@/shared/components/ui/Button';
import { Input, Select } from '@/shared/components/ui/Input';
import { Spinner } from '@/shared/components/feedback/Loader';
import { heatingApi } from '@/shared/api/heating.api';
import { queryKeys } from '@/shared/api/queryKeys';

const POLL_INTERVAL = 10_000;

function ConnectionBadge({ connected }) {
  return (
    <Badge variant={connected ? 'success' : 'danger'}>
      <span
        className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`}
      />
      {connected ? 'Connected' : 'Disconnected'}
    </Badge>
  );
}

function TempDisplay({ value, label, subLabel, large }) {
  return (
    <div className="text-center">
      <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">{label}</p>
      <p
        className={`font-mono font-bold ${large ? 'text-4xl' : 'text-2xl'} ${value !== null && value !== undefined ? 'text-white' : 'text-slate-600'}`}
      >
        {value !== null && value !== undefined ? `${value}°C` : '—'}
      </p>
      {subLabel && <p className="mt-1 text-[10px] text-slate-600">{subLabel}</p>}
    </div>
  );
}

const MODE_LABELS = ['Comfort', 'Standby', 'Economy', 'Protection', 'Auto'];
const MODE_COLORS = {
  1: 'bg-red-400',
  2: 'bg-yellow-400',
  3: 'bg-blue-400',
  4: 'bg-cyan-400',
  5: 'bg-emerald-400',
};

function SetpointIndicator({ level }) {
  return (
    <div className="flex items-center gap-1.5">
      {[1, 2, 3, 4, 5].map((l) => (
        <div
          key={l}
          className={`rounded-full transition-all duration-300 ${
            level !== null && level !== undefined && l === level
              ? `${MODE_COLORS[l]} shadow-sm shadow-white/20`
              : 'bg-white/[0.08]'
          }`}
          style={{ width: 14, height: 14 }}
          title={MODE_LABELS[l - 1]}
        />
      ))}
    </div>
  );
}

function HistoryChart({
  data,
  color = 'rgb(52, 211, 153)',
  gradientId = 'chartGrad',
  unit = '°C',
  height: chartHeight = 160,
}) {
  if (!data || data.length === 0) {
    return (
      <div
        className="flex items-center justify-center text-xs text-slate-600"
        style={{ height: chartHeight }}
      >
        No data available
      </div>
    );
  }

  const values = data.map((d) => d.value);
  const min = Math.floor(Math.min(...values) - 0.5);
  const max = Math.ceil(Math.max(...values) + 0.5);
  const range = max - min || 1;
  const latest = data[data.length - 1];

  const w = 100;
  const h = 100;
  const points = data
    .map((d, i) => {
      const x = data.length > 1 ? (i / (data.length - 1)) * w : w / 2;
      const y = h - ((d.value - min) / range) * h;
      return `${x},${y}`;
    })
    .join(' ');

  const fillPoints = `0,${h} ${points} ${w},${h}`;
  const lastX = data.length > 1 ? w : w / 2;
  const lastY = h - ((latest.value - min) / range) * h;

  return (
    <div className="relative" style={{ height: chartHeight }}>
      <div className="absolute inset-x-0 top-0 flex justify-between px-1 text-[9px] text-slate-600">
        <span>
          {max}
          {unit}
        </span>
        <span className="font-mono text-white/60">
          {latest.value}
          {unit}
        </span>
      </div>
      <div className="absolute inset-x-0 bottom-0 flex justify-between px-1 text-[9px] text-slate-600">
        <span>
          {min}
          {unit}
        </span>
        <span>{data.length} readings</span>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-full w-full px-2 py-4">
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.25" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={fillPoints} fill={`url(#${gradientId})`} />
        <polyline
          points={points}
          fill="none"
          stroke={color}
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx={lastX} cy={lastY} r="3" fill={color} vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

function HistoryTable({ data, unit = '°C' }) {
  if (!data || data.length === 0) return null;
  const recent = data.slice(-20).reverse();

  return (
    <div className="max-h-48 overflow-y-auto">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-[#161b22]">
          <tr className="text-slate-500">
            <th className="py-1.5 pr-4 text-left font-medium">Timestamp</th>
            <th className="py-1.5 text-right font-medium">Value</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.04]">
          {recent.map((d, i) => (
            <tr key={i} className="text-slate-300">
              <td className="py-1.5 pr-4 font-mono text-slate-500">
                {formatDateTime(d.timestamp)}
              </td>
              <td className="py-1.5 text-right font-mono">
                {d.value}
                {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AddRoomForm({ onAdd, isAdding }) {
  const [storey, setStorey] = useState('');
  const [room, setRoom] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const s = storey.trim();
    const r = room.trim();
    if (!s || !r) return;
    onAdd(`${s}/${r}`);
    setStorey('');
    setRoom('');
  };

  return (
    <form onSubmit={handleSubmit} className="flex items-end gap-3">
      <div className="w-32">
        <Input
          label="Storey"
          value={storey}
          onChange={(e) => setStorey(e.target.value)}
          placeholder="2ET"
        />
      </div>
      <div className="w-32">
        <Input
          label="Room"
          value={room}
          onChange={(e) => setRoom(e.target.value)}
          placeholder="232"
        />
      </div>
      <Button type="submit" size="md" disabled={isAdding || !storey.trim() || !room.trim()}>
        {isAdding ? (
          <Spinner />
        ) : (
          <svg
            className="h-4 w-4"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
        )}
        Add Room
      </Button>
    </form>
  );
}

function RoomCard({ room, levels, onSetpoint, _onRemove, _isRemoving }) {
  const [selectedLevel, setSelectedLevel] = useState('3');
  const state = room.state;

  const { data: historyData, isLoading: historyLoading } = useQuery({
    queryKey: ['heating', 'history', room.id, 'temperature'],
    queryFn: () =>
      heatingApi.getHistory(room.storey, room.room, { type: 'temperature', limit: 200 }),
    staleTime: 1000 * 60 * 5,
  });

  const { data: setpointHistory } = useQuery({
    queryKey: ['heating', 'history', room.id, 'setpoint'],
    queryFn: () => heatingApi.getHistory(room.storey, room.room, { type: 'setpoint', limit: 50 }),
    staleTime: 1000 * 60 * 5,
  });

  const latestFromHistory =
    historyData?.data?.length > 0 ? historyData.data[historyData.data.length - 1] : null;
  const latestSetpointFromHistory =
    setpointHistory?.data?.length > 0
      ? setpointHistory.data[setpointHistory.data.length - 1]
      : null;

  const displayTemp = state?.currentTemperature ?? latestFromHistory?.value ?? null;
  const displayTempSource =
    state?.currentTemperature !== null && state?.currentTemperature !== undefined
      ? 'MQTT (live)'
      : latestFromHistory
        ? 'HTTP log'
        : null;
  const displayTempTime = state?.lastTemperatureAt || latestFromHistory?.timestamp;

  const displaySetpoint = state?.currentSetpointLevel ?? latestSetpointFromHistory?.level ?? null;
  const displaySetpointLabel =
    displaySetpoint !== null && displaySetpoint !== undefined
      ? levels.find((l) => l.level === displaySetpoint)?.label || `Mode ${displaySetpoint}`
      : null;
  const displaySetpointSource =
    state?.currentSetpointLevel !== null && state?.currentSetpointLevel !== undefined
      ? 'MQTT (live)'
      : latestSetpointFromHistory
        ? 'HTTP log'
        : null;
  const displaySetpointTime = state?.lastSetpointReadAt || latestSetpointFromHistory?.timestamp;

  return (
    <Card>
      <CardHeader>
        <div>
          <h3 className="text-lg font-semibold text-white">{room.label}</h3>
          <p className="text-xs text-slate-500 mt-1">
            MQTT Topic:{' '}
            <code className="text-emerald-400/70">
              emse/fayol/{room.storey}/{room.room}/temperature/*
            </code>
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            Setpoint Topic:{' '}
            <code className="text-emerald-400/70">
              emse/fayol/{room.storey}/{room.room}/setpoint
            </code>
          </p>
        </div>
      </CardHeader>

      <CardBody className="space-y-5">
        {/* Live Values */}
        <div className="grid grid-cols-2 gap-6">
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <TempDisplay
              value={displayTemp}
              label="Thermostat Temperature"
              subLabel={
                displayTempTime
                  ? `${formatTime(displayTempTime)} via ${displayTempSource}`
                  : 'Waiting for data...'
              }
              large
            />
          </div>

          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-wider text-slate-500 mb-1">HVAC Mode</p>
              <p
                className={`text-2xl font-bold ${displaySetpoint !== null && displaySetpoint !== undefined ? 'text-amber-400' : 'text-slate-600'}`}
              >
                {displaySetpointLabel || '—'}
              </p>
              <div className="mt-2 flex justify-center">
                <SetpointIndicator level={displaySetpoint} />
              </div>
              {displaySetpointTime && (
                <p className="mt-2 text-[10px] text-slate-600">
                  {formatTime(displaySetpointTime)} via {displaySetpointSource}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Historical Temperature Chart */}
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
          <div className="flex items-center justify-between mb-2">
            <p className="text-[10px] uppercase tracking-wider text-slate-500">
              Temperature History (EMSE HTTP logs)
            </p>
            {historyData && (
              <span className="text-[9px] text-slate-600">
                {historyData.totalLines?.toLocaleString()} total records &middot; showing last{' '}
                {historyData.returned}
              </span>
            )}
          </div>
          {historyLoading ? (
            <div className="flex items-center justify-center py-8">
              <Spinner />
            </div>
          ) : (
            <HistoryChart
              data={historyData?.data}
              color="rgb(52, 211, 153)"
              gradientId={`tempGrad-${room.id}`}
              unit="°C"
              height={180}
            />
          )}
        </div>

        {/* Recent Temperature Readings */}
        {historyData?.data?.length > 0 && (
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
            <p className="mb-2 text-[10px] uppercase tracking-wider text-slate-500">
              Recent Temperature Readings
            </p>
            <HistoryTable data={historyData.data} unit="°C" />
          </div>
        )}

        {/* Setpoint History */}
        {setpointHistory?.data?.length > 0 && (
          <div className="rounded-xl border border-amber-500/10 bg-amber-500/[0.02] p-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-500">
                Setpoint History (EMSE HTTP logs)
              </p>
              <span className="text-[9px] text-slate-600">
                {setpointHistory.totalLines?.toLocaleString()} total records
              </span>
            </div>
            <div className="max-h-48 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[#161b22]">
                  <tr className="text-slate-500">
                    <th className="py-1.5 pr-4 text-left font-medium">Timestamp</th>
                    <th className="py-1.5 text-center font-medium">HVAC Mode</th>
                    <th className="py-1.5 text-right font-medium">Byte</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {setpointHistory.data
                    .slice(-20)
                    .reverse()
                    .map((d, i) => (
                      <tr key={i} className="text-slate-300">
                        <td className="py-1.5 pr-4 font-mono text-slate-500">
                          {formatDateTime(d.timestamp)}
                        </td>
                        <td className="py-1.5 text-center">
                          {d.label ? (
                            <span className="text-amber-400">{d.label}</span>
                          ) : (
                            <span className="text-slate-600">—</span>
                          )}
                        </td>
                        <td className="py-1.5 text-right font-mono text-slate-500">{d.value}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Live MQTT History */}
        {state?.temperatureHistory?.length > 0 && (
          <div className="rounded-xl border border-sky-500/20 bg-sky-500/[0.03] p-4">
            <p className="mb-2 text-[10px] uppercase tracking-wider text-sky-400">
              Live MQTT Readings (this session)
            </p>
            <HistoryChart
              data={state.temperatureHistory
                .slice()
                .reverse()
                .map((h) => ({ value: h.value, timestamp: h.timestamp }))}
              color="rgb(56, 189, 248)"
              gradientId={`liveGrad-${room.id}`}
              unit="°C"
              height={120}
            />
          </div>
        )}

        {/* Mode Control */}
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.03] p-4">
          <p className="mb-3 text-xs font-semibold text-amber-400">Set HVAC Mode</p>
          <div className="flex items-end gap-3">
            <div className="flex-1">
              <Select
                label="HVAC Mode"
                value={selectedLevel}
                onChange={(e) => setSelectedLevel(e.target.value)}
              >
                {levels.map((l) => (
                  <option key={l.level} value={l.level}>
                    {l.label} ({l.byte})
                  </option>
                ))}
              </Select>
            </div>
            <Button size="md" onClick={() => onSetpoint(room.id, parseInt(selectedLevel, 10))}>
              <svg
                className="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M6 12L3.269 3.126A59.768 59.768 0 0121.485 12 59.77 59.77 0 013.27 20.876L5.999 12zm0 0h7.5"
                />
              </svg>
              Send
            </Button>
          </div>
          {state?.lastSetpointAt && (
            <p className="mt-2 text-[10px] text-slate-500">
              Last command:{' '}
              {levels.find((l) => l.level === state.lastSetpointLevel)?.label ||
                `Mode ${state.lastSetpointLevel}`}{' '}
              at {formatTime(state.lastSetpointAt)}
            </p>
          )}
          <p className="mt-2 text-[10px] text-red-400/60">
            Warning: This controls an actual heater in the EMSE building. Please reset after
            testing.
          </p>
        </div>
      </CardBody>
    </Card>
  );
}

function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HeatingPage() {
  const queryClient = useQueryClient();
  const [selectedRoomId, setSelectedRoomId] = useState(null);

  const {
    data: roomsData,
    isLoading: roomsLoading,
    error: roomsError,
  } = useQuery({
    queryKey: queryKeys.heating.rooms,
    queryFn: heatingApi.getRooms,
    refetchInterval: POLL_INTERVAL,
  });

  const { data: levels = [] } = useQuery({
    queryKey: queryKeys.heating.setpointLevels,
    queryFn: heatingApi.getSetpointLevels,
    staleTime: Infinity,
  });

  const { data: emseStatus } = useQuery({
    queryKey: queryKeys.heating.emseStatus,
    queryFn: heatingApi.getEmseStatus,
    staleTime: 1000 * 60 * 5,
  });

  const rooms = roomsData?.rooms ?? [];
  const brokerUrl = emseStatus?.brokerUrl || 'mqtt://193.49.165.77:1883';

  // Auto-select first room when rooms load or validate selection
  useEffect(() => {
    if (rooms.length === 0) return;

    // Select first room if none selected
    if (selectedRoomId === null) {
      setSelectedRoomId(rooms[0].id);
      return;
    }

    // If selected room no longer exists, select first available
    if (!rooms.find((r) => r.id === selectedRoomId)) {
      setSelectedRoomId(rooms[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rooms.length, selectedRoomId]);

  const selectedRoom = rooms.find((r) => r.id === selectedRoomId);

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.heating.rooms });
    queryClient.invalidateQueries({ queryKey: ['services', 'actions'] });
  };

  const addRoomMutation = useMutation({
    mutationFn: (roomId) => heatingApi.addRoom(roomId),
    onSuccess: (data) => {
      if (data.alreadyExists) {
        toast.success(`Room already configured`);
      } else {
        toast.success(data.message || 'Room added');
      }
      invalidateAll();
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || err.message || 'Failed to add room');
    },
  });

  const removeRoomMutation = useMutation({
    mutationFn: (roomId) => {
      const [storey, room] = roomId.split('/');
      return heatingApi.removeRoom(storey, room);
    },
    onSuccess: (data) => {
      toast.success(data.message || 'Room removed');
      invalidateAll();
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || err.message || 'Failed to remove room');
    },
  });

  const setpointMutation = useMutation({
    mutationFn: ({ room, level }) => heatingApi.setSetpoint(room, level),
    onSuccess: (data) => {
      toast.success(data.message || 'Heating mode sent!');
      invalidateAll();
    },
    onError: (err) => {
      toast.error(err.response?.data?.error || err.message || 'Failed to set heating mode');
    },
  });

  const handleSetpoint = (room, level) => setpointMutation.mutate({ room, level });
  const handleAddRoom = (roomId) => addRoomMutation.mutate(roomId);
  const handleRemoveRoom = (roomId) => {
    if (window.confirm(`Remove room ${roomId}? This will unsubscribe from its MQTT topics.`)) {
      removeRoomMutation.mutate(roomId);
    }
  };

  const connected = roomsData?.connected ?? false;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Heating Control</h1>
          <p className="mt-1 text-sm text-slate-500">
            EMSE building heater monitoring and mode control via MQTT
          </p>
        </div>
        <div className="flex items-center gap-3">
          <ConnectionBadge connected={connected} />
          <Badge variant="neutral">Polling every {POLL_INTERVAL / 1000}s</Badge>
        </div>
      </div>

      {/* Room Selector */}
      {!roomsLoading && rooms.length > 0 && (
        <Card>
          <CardBody>
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 max-w-md">
                <label className="block text-xs font-medium text-slate-400 mb-2">Select Room</label>
                <Select
                  value={selectedRoomId || ''}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  className="w-full"
                >
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.label} — {room.id}
                    </option>
                  ))}
                </Select>
              </div>
              {selectedRoom && (
                <Button
                  variant="danger"
                  size="md"
                  onClick={() => handleRemoveRoom(selectedRoom.id)}
                  disabled={removeRoomMutation.isPending}
                >
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0"
                    />
                  </svg>
                  Remove Room
                </Button>
              )}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Broker Info + Add Room */}
      <Card>
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
            <div>
              <span className="text-slate-500">MQTT Broker:</span>{' '}
              <code className="text-emerald-400/80">{brokerUrl}</code>
            </div>
            <div>
              <span className="text-slate-500">HTTP Logs:</span>{' '}
              <code className="text-emerald-400/80">ci.mines-stetienne.fr/mqtt/...</code>
            </div>
            <div>
              <span className="text-slate-500">Rooms:</span>{' '}
              <span className="text-white">{rooms.length} configured</span>
            </div>
            <div>
              <span className="text-slate-500">MQTT:</span>{' '}
              <span className={connected ? 'text-emerald-400' : 'text-red-400'}>
                {connected ? 'Subscribed & listening' : 'Not connected'}
              </span>
            </div>
          </div>

          <div className="border-t border-white/[0.06] pt-4">
            <p className="mb-3 text-xs font-semibold text-slate-400">Add EMSE Room</p>
            <AddRoomForm onAdd={handleAddRoom} isAdding={addRoomMutation.isPending} />
            <p className="mt-2 text-[10px] text-slate-600">
              Enter the storey code (e.g. <code className="text-emerald-400/60">2ET</code>) and room
              number (e.g. <code className="text-emerald-400/60">232</code>). Rooms are persisted
              and will survive server restarts.
            </p>
          </div>
        </CardBody>
      </Card>

      {/* Loading */}
      {roomsLoading && (
        <div className="flex items-center justify-center py-12">
          <Spinner />
        </div>
      )}

      {/* Error */}
      {roomsError && (
        <Card>
          <CardBody>
            <p className="text-sm text-red-400">
              Failed to load heating data: {roomsError.message}
            </p>
          </CardBody>
        </Card>
      )}

      {/* Selected Room Card */}
      {!roomsLoading && selectedRoom && (
        <RoomCard
          key={selectedRoom.id}
          room={selectedRoom}
          levels={levels}
          onSetpoint={handleSetpoint}
        />
      )}

      {/* No rooms */}
      {!roomsLoading && rooms.length === 0 && !roomsError && (
        <Card>
          <CardBody className="py-12 text-center">
            <p className="text-slate-400">No rooms configured.</p>
            <p className="mt-1 text-xs text-slate-600">
              Add a room using the form above, or set{' '}
              <code className="text-emerald-400/70">EMSE_ROOMS=2ET/232</code> in the backend .env
              file.
            </p>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
