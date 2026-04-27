const i2c = require("i2c-bus");

module.exports = function (RED) {
    function MCP4725OutNode(config) {
        RED.nodes.createNode(this, config);
        const node = this;

        node.name = config.name;
        node.device = RED.nodes.getNode(config.device);
        node.inputMode = config.inputMode || "raw";
        node.storeEEPROM = config.storeEEPROM || false;
        node.clamp = config.clamp || false;

        let bus = null;

        function parseAddress(address) {
            if (typeof address === "number") {
                return address;
            }

            if (typeof address === "string") {
                if (address.startsWith("0x") || address.startsWith("0X")) {
                    return parseInt(address, 16);
                }
                return parseInt(address, 10);
            }

            throw new Error("Neplatná I2C adresa");
        }

        async function openBus() {
            if (!node.device) {
                throw new Error("Chýba config node");
            }

            if (!bus) {
                bus = await i2c.openPromisified(node.device.busNumber);
            }
        }

        function clampValue(value, min, max) {
            if (value < min) return min;
            if (value > max) return max;
            return value;
        }

        function toRawValue(payload) {
            if (!node.device) {
                throw new Error("Chýba config node");
            }

            const vdd = node.device.vdd;

            let value;

            switch (node.inputMode) {
                case "raw":
                    value = Number(payload);
                    break;

                case "percent":
                    value = Math.round((Number(payload) / 100) * 4095);
                    break;

                case "voltage":
                    value = Math.round((Number(payload) / vdd) * 4095);
                    break;

                default:
                    throw new Error("Neznámy inputMode");
            }

            if (Number.isNaN(value)) {
                throw new Error("msg.payload nie je číslo");
            }

            if (node.clamp) {
                value = clampValue(value, 0, 4095);
            } else {
                if (value < 0 || value > 4095) {
                    throw new Error("Výsledná DAC hodnota musí byť 0 až 4095");
                }
            }

            return value;
        }

        function rawToFastWriteBytes(value) {
            const high = (value >> 8) & 0x0F;
            const low = value & 0xFF;
            return [high, low];
        }

        function rawToEEPROMBytes(value) {
            const command = 0x60;
            const dataHigh = (value >> 4) & 0xFF;
            const dataLow = (value & 0x0F) << 4;
            return [command, dataHigh, dataLow];
        }

        node.on("input", async function (msg, send, done) {
            try {
                await openBus();

                const value = toRawValue(msg.payload);
                const address = parseAddress(node.device.address);

                let bytes;

                if (node.storeEEPROM) {
                    bytes = rawToEEPROMBytes(value);
                } else {
                    bytes = rawToFastWriteBytes(value);
                }

                const buffer = Buffer.from(bytes);
                await bus.i2cWrite(address, buffer.length, buffer);

                msg.payload = value;
                msg.i2c = {
                    busNumber: node.device.busNumber,
                    addressHex: "0x" + address.toString(16),
                    addressDec: address,
                    bytes: bytes,
                    mode: node.inputMode,
                    vdd: node.device.vdd,
                    storeEEPROM: !!node.storeEEPROM
                };

                node.status({
                    fill: "green",
                    shape: "dot",
                    text: "DAC=" + value
                });

                send(msg);
                done();
            } catch (err) {
                node.status({
                    fill: "red",
                    shape: "ring",
                    text: err.message
                });
                done(err);
            }
        });

        node.on("close", async function (done) {
            try {
                if (bus) {
                    await bus.close();
                    bus = null;
                }
                done();
            } catch (err) {
                done(err);
            }
        });
    }

    RED.nodes.registerType("mcp4725-out", MCP4725OutNode);
};