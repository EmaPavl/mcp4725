module.exports = function (RED) {
    function MCP4725ConfigNode(config) {
        RED.nodes.createNode(this, config);

        this.name = config.name;
        this.busNumber = parseInt(config.busNumber, 10);
        this.address = config.address;
        this.vdd = parseFloat(config.vdd);
    }

    RED.nodes.registerType("mcp4725-config", MCP4725ConfigNode);
};