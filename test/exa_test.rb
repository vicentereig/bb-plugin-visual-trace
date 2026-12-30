# frozen_string_literal: true

require "minitest/autorun"
require_relative "exa/util"
require_relative "exa/stream"

# Real Exa code with a deterministic chunk source. No network or API key.
class IteratorIntegrationTest < Minitest::Test
  def setup
    @calls = 0
    @chunks = ["A", "B", "C"]
    @enum = Exa::Internal::Util.fused_enum(@chunks.each) { @calls += 1 }
    @stream = Exa::Internal::Transport::Stream.new(headers: {}, stream: @enum)
  end

  def assert_closed_once
    assert_equal 1, @calls
    2.times { @stream.close }
    assert_equal 1, @calls
  end

  def test_normal_completion_and_replayable_source
    assert_equal 0, @calls
    assert_equal @chunks, @stream.to_a
    assert_closed_once
    assert_equal @chunks, @stream.to_a
    assert_equal 1, @calls
  end

  def test_break
    @stream.each do |chunk|
      assert_equal "A", chunk
      assert_equal 0, @calls
      break
    end
    assert_closed_once
  end

  def test_exception_propagates
    error = assert_raises(RuntimeError) { @stream.each { raise "consumer" } }
    assert_equal "consumer", error.message
    assert_closed_once
  end

  def test_explicit_close_before_iteration
    @stream.close
    assert_closed_once
    assert_equal @chunks, @stream.to_a
    assert_equal 1, @calls
  end

  def test_sse_break_propagates_through_decoders
    @chunks.replace(["data: {\"id\":", "1}\n\n", "data: {\"id\":2}\n\n"])
    assert_equal({id: 1}, @stream.each_event_json.first.fetch(:data))
    assert_closed_once
  end
end

class CleanupOrderTest < Minitest::Test
  [:normal, :break, :error].each do |scenario|
    define_method("test_each_line_#{scenario}") do
      log = []
      enum = Exa::Internal::Util.fused_enum(["A\n", "B\n", "C\n"].each) { log << :callback }
      stream = Exa::Internal::Transport::Stream.new(headers: {}, stream: enum)
      hook = Module.new do
        define_method(:close) do
          log << :close
          super()
        end
      end
      stream.extend(hook)
      begin
        stream.each_line do |line|
          log << line
          break if scenario == :break && line == "B"
          raise "reader" if scenario == :error && line == "B"
        end
      rescue RuntimeError => e
        log << e.message
      end
      expected = scenario == :normal ? %w[A B C] : %w[A B]
      expected.push(:callback, :close)
      expected << "reader" if scenario == :error
      assert_equal expected, log
      stream.close
      assert_equal 1, log.count(:callback)
    end
  end
end

# Replay the exact example body in irregular reads, including a split JSON event.
class HttpLessonTest < Minitest::Test
  def setup
    html = File.read(File.expand_path("../http.html", __dir__))
    fixture = JSON.parse(html[/<script type="application\/json" id="fixture">(.*?)<\/script>/m, 1])
    @parts = fixture.fetch("events").map(&:last)
    @events = @parts.map { |part| "data: #{JSON.generate(answer: part)}\n\n" }
    @calls = 0
    @shown = []
  end

  def reader(source)
    chunks = Exa::Internal::Util.fused_enum(source) { @calls += 1 }
    Exa::Internal::Transport::Stream.new(headers: {"content-type" => "text/event-stream"}, stream: chunks)
  end

  def test_full_body_and_progressive_reader_show_the_same_text
    bytes = @events.join
    chunks = bytes.chars.each_slice(7).map(&:join)
    source = reader(chunks)
    source.each_event_json { |event| @shown << event[:data][:answer] }
    assert_equal @parts, @shown
    buffered = reader([bytes]).each_event_json.map { |e| e[:data][:answer] }.join
    assert_equal buffered, @shown.join
    assert_equal 2, @calls # two independent readers
  end

  def test_stop_does_not_read_another_event
    source = reader(Enumerator.new do |y|
      @events.first(4).each { |event| y << event }
      flunk "read past the stopping point"
    end)
    source.each_event_json do |event|
      @shown << event[:data][:answer]
      break if @shown.length == 4
    end
    source.close
    assert_equal @parts.first(4), @shown
    assert_equal 1, @calls
  end

  def test_failed_read_keeps_only_complete_events
    ["", 'data: {"answer":"'].each do |fragment|
      @shown.clear
      source = reader(Enumerator.new do |y|
        y << @events.first(4).join + fragment
        raise IOError, "disconnected"
      end)
      assert_raises(IOError) { source.each_event_json { |e| @shown << e[:data][:answer] } }
      assert_equal @parts.first(4), @shown
      source.close
    end
    assert_equal 2, @calls
  end
end
