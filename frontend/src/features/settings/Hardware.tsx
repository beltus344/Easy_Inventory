import { useState } from 'react'
import { simulators } from '@/hardware/simulators/devices'
import { hardware } from '@/hardware/bridgeClient'
import { Button } from '@/components/ui/button'
export function Hardware() {
  const [result, set] = useState('')
  return (
    <section className="panel stack">
      <h2>Hardware</h2>
      <p>Bridge disconnected · {hardware.url}</p>
      {hardware.simulated ? (
        <>
          <p>Simulations only. Use Attendance to record simulated device events.</p>
          <div className="row wrap">
            {Object.entries(simulators).map(([name, run]) => (
              <Button
                key={name}
                variant="outline"
                onClick={() => {
                  const v = run()
                  set(v.mode + ' · ' + v.device + ' · ' + v.detail + ' · ' + v.at)
                }}
              >
                {name}
              </Button>
            ))}
          </div>
          <output>{result}</output>
        </>
      ) : (
        <p>Hardware simulation is disabled.</p>
      )}
    </section>
  )
}
