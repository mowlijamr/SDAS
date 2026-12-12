export function buildCotaPayload({ cotaID, deviceType = '1', frequency = '5', machines = [] }) {
  const payload = {
    cotaID: String(cotaID),
    device_type: String(deviceType),
    num_of_machine: String(machines.length),
    frequency: frequency === undefined || frequency === null ? 'null' : String(frequency)
  };
  machines.forEach((m, i) => {
    const key = `machine_${i + 1}`;
    const comm = m.comm || {};
    const host = comm.host ?? m.host;
    const port = comm.port ?? m.port ?? 502;
    const blocks = comm.functionBlocks ?? m.functionBlocks ?? [];
    payload[key] = {
      machineId: String(m.machineId),
      host: String(host),
      port: String(port),
      functions: blocks.map((fb) => {
        const fieldsArr = Array.isArray(fb.fields) ? fb.fields : [];
        return {
          function_code: String(fb.code),
          fields: fieldsArr.map((f) => ({
            fieldName: String(f.fieldName),
            startAddress: Number(f.startAddress),
            count: Number(f.count ?? 1),
            logic: f.logic ?? ''
          }))
        };
      })
    };
  });
  return payload;
}
