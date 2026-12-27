module packet_fifo(input core_clk, input [7:0] din, output [3:0] dout);
  wire n1;
  BUF_X1 u0 (.A(din[0]), .Z(n1));
  DFF_MISSING u1 (.CLK(core_clk), .D(n1), .Q(dout[0]));
endmodule
