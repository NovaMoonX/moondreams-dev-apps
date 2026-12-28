"""Passes a port on, as slowly as a real signal: the test servers sit on the runner and answer at once, which no phone
gets. Used by scripts/ciOpenTime.sh. Usage: ciSlowNet.py <listen port> <to port> <round trip in ms> <round trips to connect>
"""
import asyncio
import sys

LISTEN, TO, TRIP_MS, SETUP = (int(value) for value in sys.argv[1:5])
ONE_WAY = TRIP_MS / 2000


async def carry(reader, writer):
    """Everything arrives half a round trip late, in order, without holding up what comes behind it."""
    loop = asyncio.get_running_loop()
    queue = asyncio.Queue()

    async def send():
        while True:
            due, data = await queue.get()
            await asyncio.sleep(max(0, due - loop.time()))
            if not data:
                writer.close()
                return
            writer.write(data)
            await writer.drain()

    sending = asyncio.create_task(send())
    try:
        while data := await reader.read(65536):
            queue.put_nowait((loop.time() + ONE_WAY, data))
    finally:
        queue.put_nowait((loop.time() + ONE_WAY, b''))
    await sending


async def phone(reader, writer):
    # The look-up, the connection and its lock (TLS): round trips a real server costs before the first word.
    await asyncio.sleep(SETUP * TRIP_MS / 1000)
    to_reader, to_writer = await asyncio.open_connection('127.0.0.1', TO)
    await asyncio.gather(carry(reader, to_writer), carry(to_reader, writer), return_exceptions=True)


async def main():
    async with await asyncio.start_server(phone, '127.0.0.1', LISTEN) as server:
        await server.serve_forever()


asyncio.run(main())
