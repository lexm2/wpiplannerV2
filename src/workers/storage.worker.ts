import { WorkerRequest, WorkerResponse } from './protocol';
import { compressSchedule } from './compress';

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, type, payload } = event.data;
  const typedPayload = payload as { data?: unknown };

  try {
    const result = compressSchedule(typedPayload.data);

    const response: WorkerResponse = {
      id,
      type,
      success: true,
      data: result,
    };

    self.postMessage(response);
  } catch (error) {
    const response: WorkerResponse = {
      id,
      type,
      success: false,
      error: (error as Error).message,
    };

    self.postMessage(response);
  }
};
