module packet_fifo_tb;
  logic core_clk;
  logic [7:0] din;
  logic [3:0] dout;
  packet_fifo dut(.core_clk(core_clk), .din(din), .dout(dout));
endmodule
