module packet_fifo (
  input  logic core_clk,
  input  logic [7:0] din,
  output logic [3:0] dout
);
  logic [3:0] data;
  assign data = din;
  always_ff @(posedge core_clk) dout <= data;
endmodule
