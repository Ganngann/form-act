import { useState, useEffect, useMemo } from "react"
import { format } from "date-fns"
import { API_URL } from "@/lib/config"

export type Zone = { id: string; name: string }
export type Trainer = { id: string; firstName: string; lastName: string }
export type Unavailability = { id: string; date: string; slot: string }
export type Session = { date: string; slot: string; status: string }

interface UseBookingLogicProps {
  formation: {
    id: string
    title: string
    durationType: string // 'HALF_DAY' | 'FULL_DAY'
    isExpertise: boolean
  }
}

export function useBookingLogic({ formation }: UseBookingLogicProps) {
  const [zones, setZones] = useState<Zone[]>([])
  const [selectedZone, setSelectedZone] = useState<string>("")

  const [trainers, setTrainers] = useState<Trainer[]>([])
  const [selectedTrainer, setSelectedTrainer] = useState<string>("")

  const [availability, setAvailability] = useState<{
      sessions: Session[],
      unavailabilities: Unavailability[],
      availabilities: Unavailability[],
      defaultAvailableDays: number[]
  }>({ sessions: [], unavailabilities: [], availabilities: [], defaultAvailableDays: [1,2,3,4,5] })
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined)
  const [selectedSlot, setSelectedSlot] = useState<string>("")

  const [loadingZones, setLoadingZones] = useState(false)
  const [loadingTrainers, setLoadingTrainers] = useState(false)
  const [loadingAvailability, setLoadingAvailability] = useState(false)

  useEffect(() => {
    setLoadingZones(true)
    fetch(`${API_URL}/zones`)
      .then((res) => res.json())
      .then((data) => {
        setZones(data)
        setLoadingZones(false)
      })
      .catch((err) => {
        console.error(err)
        setLoadingZones(false)
      })
  }, [])

  useEffect(() => {
    if (!selectedZone) return
    setLoadingTrainers(true)
    setTrainers([])
    setSelectedTrainer("")
    setAvailability({ sessions: [], unavailabilities: [], availabilities: [], defaultAvailableDays: [1,2,3,4,5] })
    setSelectedDate(undefined)

    let url = `${API_URL}/dispatcher/trainers?zoneId=${selectedZone}&formationId=${formation.id}`

    fetch(url)
      .then((res) => res.json())
      .then((data) => {
        setTrainers(data)
        setLoadingTrainers(false)

        if (data.length === 1) {
          setSelectedTrainer(data[0].id)
        }
      })
      .catch((err) => {
        console.error(err)
        setLoadingTrainers(false)
      })
  }, [selectedZone, formation.isExpertise, formation.id])

  // ⚡ Bolt: Memoize availability maps by date to prevent O(N) filtering inside calendar rendering loops
  const { sessionsMap, unavailabilitiesMap, availabilitiesMap } = useMemo(() => {
    const sMap: Record<string, Session[]> = {};
    const uMap: Record<string, Unavailability[]> = {};
    const aMap: Record<string, Unavailability[]> = {};

    (availability.sessions || []).forEach(s => {
      const ymd = s.date.substring(0, 10);
      if (!sMap[ymd]) sMap[ymd] = [];
      sMap[ymd].push(s);
    });

    (availability.unavailabilities || []).forEach(u => {
      const ymd = u.date.substring(0, 10);
      if (!uMap[ymd]) uMap[ymd] = [];
      uMap[ymd].push(u);
    });

    (availability.availabilities || []).forEach(a => {
      const ymd = a.date.substring(0, 10);
      if (!aMap[ymd]) aMap[ymd] = [];
      aMap[ymd].push(a);
    });

    return { sessionsMap: sMap, unavailabilitiesMap: uMap, availabilitiesMap: aMap };
  }, [availability.sessions, availability.unavailabilities, availability.availabilities]);

  useEffect(() => {
    if (!selectedTrainer) return

    // Manual handling: No availability check
    if (selectedTrainer === 'manual') {
        setAvailability({ sessions: [], unavailabilities: [], availabilities: [], defaultAvailableDays: [1,2,3,4,5] });
        setSelectedDate(undefined);
        setSelectedSlot("");
        return;
    }

    setLoadingAvailability(true)
    setAvailability({ sessions: [], unavailabilities: [], availabilities: [], defaultAvailableDays: [1,2,3,4,5] })
    setSelectedDate(undefined)
    setSelectedSlot("")

    fetch(`${API_URL}/trainers/${selectedTrainer}/availability`)
      .then((res) => res.json())
      .then((data) => {
        setAvailability({
            sessions: data.sessions || [],
            unavailabilities: data.unavailabilities || [],
            availabilities: data.availabilities || [],
            defaultAvailableDays: typeof data.defaultAvailableDays === "string" ? JSON.parse(data.defaultAvailableDays) : data.defaultAvailableDays || [1,2,3,4,5],
        })
        setLoadingAvailability(false)
      })
      .catch((err) => {
        console.error(err)
        setLoadingAvailability(false)
      })
  }, [selectedTrainer])

  const isDateDisabled = (date: Date) => {
    // Disable past dates
    const today = new Date();
    today.setHours(0,0,0,0);
    if (date < today) return true;

    // If manual request, all future dates are available
    if (selectedTrainer === 'manual') return false;

    const ymd = format(date, 'yyyy-MM-dd')
    const sessionsOnDate = sessionsMap[ymd] || []
    const unavailabilitiesOnDate = unavailabilitiesMap[ymd] || []
    const availabilitiesOnDate = availabilitiesMap[ymd] || []

    const hasAMAvail = availabilitiesOnDate.some(a => a.slot === 'AM' || a.slot === 'ALL_DAY');
    const hasPMAvail = availabilitiesOnDate.some(a => a.slot === 'PM' || a.slot === 'ALL_DAY');

    // Check default days, but allow override by exceptional availability
    const dayOfWeek = date.getDay();
    const isDefaultDay = availability.defaultAvailableDays && availability.defaultAvailableDays.includes(dayOfWeek);

    if (!isDefaultDay) {
        if (formation.durationType === 'FULL_DAY') {
             if (!(hasAMAvail && hasPMAvail)) return true;
        } else {
             if (!hasAMAvail && !hasPMAvail) return true;
        }
    }

    if (unavailabilitiesOnDate.some(u => u.slot === 'ALL_DAY')) return true;

    const hasAMUnavail = unavailabilitiesOnDate.some(u => u.slot === 'AM');
    const hasPMUnavail = unavailabilitiesOnDate.some(u => u.slot === 'PM');

    if (formation.durationType === 'FULL_DAY') {
        if (sessionsOnDate.length > 0 || hasAMUnavail || hasPMUnavail) return true;
    } else {
        if (sessionsOnDate.some(s => s.slot === 'ALL_DAY')) return true;
        const hasAM = sessionsOnDate.some(s => s.slot === 'AM') || hasAMUnavail;
        const hasPM = sessionsOnDate.some(s => s.slot === 'PM') || hasPMUnavail;

        // If it's a non-default day, we only consider it disabled if the SPECIFIC available slot is taken
        if (!isDefaultDay) {
            const amTaken = !hasAMAvail || hasAM;
            const pmTaken = !hasPMAvail || hasPM;
            if (amTaken && pmTaken) return true;
            return false;
        }

        if (hasAM && hasPM) return true;
    }
    return false;
  }

  const handleDateSelect = (date: Date | undefined) => {
      setSelectedDate(date);
      setSelectedSlot("");
      if (formation.durationType === 'FULL_DAY' && date) {
          setSelectedSlot("ALL_DAY");
      }
  }

  const getAvailableSlots = () => {
      if (!selectedDate || formation.durationType === 'FULL_DAY') return [];

      // Manual mode: slots are generic and always available
      if (selectedTrainer === 'manual') {
          return ['AM', 'PM'];
      }

      const ymd = format(selectedDate, 'yyyy-MM-dd')
      const sessionsOnDate = sessionsMap[ymd] || []
      const unavailabilitiesOnDate = unavailabilitiesMap[ymd] || []
      const availabilitiesOnDate = availabilitiesMap[ymd] || []

      const slots = [];
      const hasAMSession = sessionsOnDate.some(s => s.slot === 'AM');
      const hasPMSession = sessionsOnDate.some(s => s.slot === 'PM');
      const hasAMUnavail = unavailabilitiesOnDate.some(u => u.slot === 'AM');
      const hasPMUnavail = unavailabilitiesOnDate.some(u => u.slot === 'PM');

      const hasAMAvail = availabilitiesOnDate.some(a => a.slot === 'AM' || a.slot === 'ALL_DAY');
      const hasPMAvail = availabilitiesOnDate.some(a => a.slot === 'PM' || a.slot === 'ALL_DAY');

      const dayOfWeek = selectedDate.getDay();
      const isDefaultDay = availability.defaultAvailableDays && availability.defaultAvailableDays.includes(dayOfWeek);

      if (!hasAMSession && !hasAMUnavail && (isDefaultDay || hasAMAvail)) slots.push('AM');
      if (!hasPMSession && !hasPMUnavail && (isDefaultDay || hasPMAvail)) slots.push('PM');

      return slots;
  }

  return {
    zones,
    selectedZone,
    setSelectedZone,
    trainers,
    selectedTrainer,
    setSelectedTrainer,
    availability,
    selectedDate,
    setSelectedDate, // Exposed for direct manipulation if needed, but handleDateSelect is preferred
    handleDateSelect,
    selectedSlot,
    setSelectedSlot,
    loadingZones,
    loadingTrainers,
    loadingAvailability,
    isDateDisabled,
    getAvailableSlots,
    // Derived state or helpers
    canBook: !!selectedDate && !!selectedSlot
  }
}
